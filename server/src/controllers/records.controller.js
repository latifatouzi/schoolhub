import { query } from '../config/db.js';
import { Grades, Absences } from '../models/index.js';
import { HttpError } from '../utils.js';
import { logAudit } from '../services/audit.js';
import { visibleStudentIds, assertStudentVisible } from '../services/scope.js';

// ?academicYear=AAAA-AAAA : ne renvoie que l'année affichée (réponses plus légères quand les années s'accumulent)
const scopedList = async (Model, req, res) => {
  const ids = await visibleStudentIds(req.user);
  const year = /^\d{4}-\d{4}$/.test(String(req.query.academicYear || '')) ? String(req.query.academicYear) : null;
  const where = [], params = [];
  if (ids !== null) { params.push(ids); where.push(`student_id = ANY($${params.length + 1}::uuid[])`); }
  if (year) { params.push(year); where.push(`academic_year = $${params.length + 1}`); }
  res.json(await Model.list(req.user.schoolId, { where: where.join(' AND '), params }));
};
async function requireStudent(req, studentId) {
  const ok = await assertStudentVisible(req.user, studentId);
  if (!ok) throw new HttpError(403, "Cet élève n'appartient pas à votre périmètre.");
  const s = (await query('SELECT id, class_id, first_name, last_name FROM students WHERE id=$1 AND school_id=$2', [studentId, req.user.schoolId])).rows[0];
  if (!s) throw new HttpError(404, 'Élève introuvable.');
  return s;
}

// ---------------- Notes ----------------
export const listGrades = (req, res) => (['ACCOUNTANT'].includes(req.user.role) ? res.json([]) : scopedList(Grades, req, res));
export async function createGrade(req, res) {
  const st = await requireStudent(req, req.body.studentId);
  const g = await Grades.insert(req.user.schoolId, { ...req.body, classId: req.body.classId || st.class_id });
  await logAudit(req.user, 'CREATION', 'Grade', g.id, `Attribution note : ${g.score}/20 (coeff ${g.coefficient})`);
  res.status(201).json(g);
}
export async function updateGrade(req, res) {
  const cur = await Grades.get(req.user.schoolId, req.params.id);
  if (!cur) throw new HttpError(404, 'Note introuvable.');
  await requireStudent(req, cur.studentId);
  const { studentId, ...rest } = req.body; // l'élève d'une note ne change pas
  const g = await Grades.update(req.user.schoolId, cur.id, rest);
  await logAudit(req.user, 'MODIFICATION', 'Grade', g.id, `Modification de la note de l'élève à ${g.score}/20`);
  res.json(g);
}
export async function deleteGrade(req, res) {
  const cur = await Grades.get(req.user.schoolId, req.params.id);
  if (!cur) throw new HttpError(404, 'Note introuvable.');
  await requireStudent(req, cur.studentId);
  await Grades.remove(req.user.schoolId, cur.id);
  await logAudit(req.user, 'SUPPRESSION', 'Grade', cur.id, "Suppression d'une note d'évaluation");
  res.json({ message: 'Note supprimée.' });
}

// ---------------- Absences ----------------
export const listAbsences = (req, res) => (['ACCOUNTANT'].includes(req.user.role) ? res.json([]) : scopedList(Absences, req, res));
export async function createAbsence(req, res) {
  await requireStudent(req, req.body.studentId);
  const a = await Absences.insert(req.user.schoolId, { ...req.body, status: 'NON_JUSTIFIEE', isJustified: false });
  await logAudit(req.user, 'CREATION', 'Absence', a.id, `Enregistrement absence (${a.durationHours}h le ${a.date})`);
  res.status(201).json(a);
}
/** Le parent dépose une justification : statut -> EN_ATTENTE_VALIDATION. */
export async function justifyAbsence(req, res) {
  const cur = await Absences.get(req.user.schoolId, req.params.id);
  if (!cur || cur.studentId !== req.user.linkedStudentId) throw new HttpError(404, 'Absence introuvable.');
  if (cur.status !== 'NON_JUSTIFIEE') throw new HttpError(409, 'Cette absence a déjà fait l\'objet d\'une justification.');
  const a = await Absences.update(req.user.schoolId, cur.id, {
    justificationReason: req.body.reason, justifiedByParentDate: new Date().toISOString(), status: 'EN_ATTENTE_VALIDATION' });
  await logAudit(req.user, 'MODIFICATION', 'Absence', a.id, `Dépôt de justification par le parent : ${req.body.reason}`);
  res.json(a);
}
export async function validateAbsence(req, res) {
  const cur = await Absences.get(req.user.schoolId, req.params.id);
  if (!cur) throw new HttpError(404, 'Absence introuvable.');
  await requireStudent(req, cur.studentId);
  const j = req.body.justified;
  const a = await Absences.update(req.user.schoolId, cur.id, { isJustified: j, status: j ? 'JUSTIFIEE' : 'NON_JUSTIFIEE' });
  await logAudit(req.user, 'MODIFICATION', 'Absence', a.id, `Validation administrative de l'absence : ${j ? 'Justifiée' : 'Rejetée'}`);
  res.json(a);
}
export async function deleteAbsence(req, res) {
  const cur = await Absences.get(req.user.schoolId, req.params.id);
  if (!cur) throw new HttpError(404, 'Absence introuvable.');
  await requireStudent(req, cur.studentId);
  await Absences.remove(req.user.schoolId, cur.id);
  await logAudit(req.user, 'SUPPRESSION', 'Absence', cur.id, "Suppression fiche d'absence");
  res.json({ message: 'Absence supprimée.' });
}
