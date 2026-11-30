import { query } from '../config/db.js';
import { Homeworks, Submissions } from '../models/index.js';
import { HttpError } from '../utils.js';
import { logAudit, notify } from '../services/audit.js';
import { teacherClassIds } from '../services/scope.js';
import { isManager } from '../config/roles.js';

const NIL = '00000000-0000-0000-0000-000000000000';
const studentClass = async (u) => (await query('SELECT class_id FROM students WHERE id=$1 AND school_id=$2', [u.linkedStudentId || NIL, u.schoolId])).rows[0]?.class_id || NIL;

async function ownedHomework(req) {
  const hw = await Homeworks.get(req.user.schoolId, req.params.id);
  if (!hw) throw new HttpError(404, 'Devoir introuvable.');
  if (req.user.role === 'TEACHER' && hw.teacherId !== req.user.id) throw new HttpError(403, 'Ce devoir appartient à un autre enseignant.');
  return hw;
}

export async function listHomeworks(req, res) {
  const { role, schoolId, id } = req.user;
  if (isManager(role)) return res.json(await Homeworks.list(schoolId));
  if (role === 'TEACHER') return res.json(await Homeworks.list(schoolId, { where: 'teacher_id=$2', params: [id] }));
  if (role === 'PARENT' || role === 'STUDENT') return res.json(await Homeworks.list(schoolId, { where: 'class_id=$2', params: [await studentClass(req.user)] }));
  res.json([]);
}

export async function createHomework(req, res) {
  const { schoolId, role, id } = req.user;
  const b = req.body;
  if (role === 'TEACHER' && !(await teacherClassIds(schoolId, id)).includes(b.classId)) throw new HttpError(403, "Cette classe ne fait pas partie de vos classes.");
  let teacherId = role === 'TEACHER' ? id : b.teacherId;
  const isTeacher = async (t) => !!t && (await query("SELECT 1 FROM users WHERE id=$1 AND school_id=$2 AND role='TEACHER'", [t, schoolId])).rowCount > 0;
  if (!(await isTeacher(teacherId))) {
    // Un administrateur publie pour le compte de l'enseignant titulaire de la classe
    const cls = (await query('SELECT main_teacher_id FROM classes WHERE id=$1 AND school_id=$2', [b.classId, schoolId])).rows[0];
    if (!cls) throw new HttpError(400, 'Classe introuvable dans votre établissement.');
    if (!(await isTeacher(cls.main_teacher_id))) throw new HttpError(400, "Cette classe n'a pas d'enseignant titulaire : affectez-en un (onglet Classes) avant de publier un devoir.");
    teacherId = cls.main_teacher_id;
  }
  const hw = await Homeworks.insert(schoolId, { ...b, teacherId, correctionPublished: false });
  const meta = (await query('SELECT c.name AS cls, s.name AS sub FROM classes c, subjects s WHERE c.id=$1 AND c.school_id=$3 AND s.id=$2 AND s.school_id=$3', [hw.classId, hw.subjectId, schoolId])).rows[0] || {};
  await notify(schoolId, { recipientName: `Classe ${meta.cls || ''}`, recipientContact: `Tous les élèves et parents de ${meta.cls || ''}`, type: 'DEVOIR', channel: 'Push PWA',
    summary: `Nouveau devoir en ${meta.sub || ''} : "${hw.title}" (À rendre avant le ${hw.dueDate}).` });
  await logAudit(req.user, 'CREATION', 'Homework', hw.id, `Publication nouveau devoir "${hw.title}" pour ${meta.cls || ''}`);
  res.status(201).json(hw);
}

export async function updateHomework(req, res) {
  const cur = await ownedHomework(req);
  const { teacherId, ...rest } = req.body;
  const hw = await Homeworks.update(req.user.schoolId, cur.id, isManager(req.user.role) && teacherId ? { ...rest, teacherId } : rest);
  await logAudit(req.user, 'MODIFICATION', 'Homework', hw.id, `Mise à jour devoir "${hw.title}"`);
  res.json(hw);
}

export async function deleteHomework(req, res) {
  const cur = await ownedHomework(req);
  const n = (await query('SELECT count(*)::int AS n FROM homework_submissions WHERE homework_id=$1 AND school_id=$2', [cur.id, req.user.schoolId])).rows[0].n;
  if (n > 0) throw new HttpError(409, `Suppression impossible : ${n} élève(s) ont déjà rendu leur travail pour ce devoir.`);
  await Homeworks.remove(req.user.schoolId, cur.id);
  await logAudit(req.user, 'SUPPRESSION', 'Homework', cur.id, `Suppression devoir "${cur.title}"`);
  res.json({ message: 'Devoir supprimé avec succès.' });
}

export async function publishCorrection(req, res) {
  const cur = await ownedHomework(req);
  const hw = await Homeworks.update(req.user.schoolId, cur.id, { correctionFile: req.body.correctionFileName, correctionPublished: true });
  await logAudit(req.user, 'MODIFICATION', 'Homework', hw.id, 'Publication du corrigé officiel type');
  res.json(hw);
}

// ---------------- Rendus ----------------
export async function listSubmissions(req, res) {
  const { role, schoolId, id, linkedStudentId } = req.user;
  if (isManager(role)) return res.json(await Submissions.list(schoolId));
  if (role === 'TEACHER') return res.json(await Submissions.list(schoolId, { where: 'homework_id IN (SELECT id FROM homeworks WHERE teacher_id=$2 AND school_id=$1)', params: [id] }));
  if (role === 'STUDENT' || role === 'PARENT') return res.json(await Submissions.list(schoolId, { where: 'student_id=$2', params: [linkedStudentId || NIL] }));
  res.json([]);
}

/** L'élève dépose (ou remplace) son travail ; le retard est calculé par le serveur. */
export async function submitHomework(req, res) {
  const { schoolId, linkedStudentId } = req.user;
  const hw = await Homeworks.get(schoolId, req.params.id);
  if (!hw || hw.classId !== (await studentClass(req.user))) throw new HttpError(404, 'Devoir introuvable.');
  const isLate = Date.now() > new Date(`${hw.dueDate}T23:59:59`).getTime();
  const { rows } = await query(
    `INSERT INTO homework_submissions (school_id, homework_id, student_id, content, file_name, is_late)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (homework_id, student_id) DO UPDATE SET content=$4, file_name=$5, is_late=$6, submitted_at=now(),
       score=NULL, teacher_feedback=NULL, graded_at=NULL, parent_acknowledged=false, parent_acknowledged_at=NULL RETURNING *`,
    [schoolId, hw.id, linkedStudentId, req.body.content, req.body.fileName || null, isLate]);
  const sub = Submissions.toApi(rows[0]);
  const st = (await query('SELECT first_name, last_name FROM students WHERE id=$1', [linkedStudentId])).rows[0];
  const t = (await query('SELECT name, email FROM users WHERE id=$1', [hw.teacherId])).rows[0];
  await notify(schoolId, { recipientName: t?.name || 'Enseignant', recipientContact: t?.email || '', type: 'DEVOIR', channel: 'Push PWA',
    summary: `L'élève ${st.first_name} ${st.last_name} a déposé son travail pour "${hw.title}".` });
  await logAudit(req.user, 'CREATION', 'HomeworkSubmission', sub.id, `Dépôt de devoir par l'élève.`);
  res.status(201).json(sub);
}

export async function gradeSubmission(req, res) {
  const { schoolId } = req.user;
  const sub = await Submissions.get(schoolId, req.params.id);
  if (!sub) throw new HttpError(404, 'Rendu introuvable.');
  const hw = await Homeworks.get(schoolId, sub.homeworkId);
  if (req.user.role === 'TEACHER' && hw.teacherId !== req.user.id) throw new HttpError(403, 'Ce devoir appartient à un autre enseignant.');
  if (req.body.score > hw.maxScore) throw new HttpError(400, `La note ne peut pas dépasser ${hw.maxScore}.`);
  const out = await Submissions.update(schoolId, sub.id, { score: req.body.score, teacherFeedback: req.body.feedback, gradedAt: new Date().toISOString() });
  const st = (await query('SELECT first_name, last_name, parent_email FROM students WHERE id=$1', [sub.studentId])).rows[0];
  await notify(schoolId, { recipientName: `${st.first_name} ${st.last_name} & Parents`, recipientContact: st.parent_email || '', type: 'NOTE', channel: 'Push PWA',
    summary: `Note attribuée pour le devoir "${hw.title}" : ${req.body.score}/${hw.maxScore}.` });
  await logAudit(req.user, 'MODIFICATION', 'HomeworkSubmission', sub.id, `Notation devoir : ${req.body.score}/${hw.maxScore} attribuée`);
  res.json(out);
}

export async function acknowledgeSubmission(req, res) {
  const sub = await Submissions.get(req.user.schoolId, req.params.id);
  if (!sub || sub.studentId !== req.user.linkedStudentId) throw new HttpError(404, 'Rendu introuvable.');
  const out = await Submissions.update(req.user.schoolId, sub.id, { parentAcknowledged: true, parentAcknowledgedAt: new Date().toISOString() });
  await logAudit(req.user, 'MODIFICATION', 'HomeworkSubmission', sub.id, 'Marquage "Vu par le parent" effectué.');
  res.json(out);
}
