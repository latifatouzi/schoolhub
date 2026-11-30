import { query, withTransaction } from '../config/db.js';
import { Students, Enrollments } from '../models/index.js';
import { HttpError } from '../utils.js';
import { logAudit, nextCounter } from '../services/audit.js';
import { visibleStudentIds } from '../services/scope.js';

async function assertClassOpen(db, schoolId, classId, ignoreStudentId = null) {
  if (!classId) return;
  const c = (await db.query('SELECT name, max_capacity FROM classes WHERE id=$1 AND school_id=$2', [classId, schoolId])).rows[0];
  if (!c) throw new HttpError(400, 'Classe introuvable dans votre établissement.');
  const n = (await db.query(
    "SELECT count(*)::int AS n FROM students WHERE school_id=$1 AND class_id=$2 AND status='ACTIF' AND id<>COALESCE($3::uuid, '00000000-0000-0000-0000-000000000000')",
    [schoolId, classId, ignoreStudentId])).rows[0].n;
  if (n >= c.max_capacity) throw new HttpError(409, `La classe ${c.name} est complète (${c.max_capacity} élèves maximum).`);
}

async function recordEnrollment(db, schoolId, s) {
  await db.query(
    `INSERT INTO enrollments (school_id, student_id, class_id, academic_year, status) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (student_id, academic_year) DO UPDATE SET class_id=EXCLUDED.class_id, status=EXCLUDED.status`,
    [schoolId, s.id, s.classId || null, s.academicYear, s.status]);
}

export async function listStudents(req, res) {
  const ids = await visibleStudentIds(req.user);
  const all = ids === null
    ? await Students.list(req.user.schoolId)
    : await Students.list(req.user.schoolId, { where: 'id = ANY($2::uuid[])', params: [ids] });
  // Les données médicales ne sont visibles que par l'administration et l'enseignant concerné
  const hideMedical = !['ADMIN', 'DIRECTOR', 'TEACHER'].includes(req.user.role);
  res.json(hideMedical ? all.map((s) => ({ ...s, medicalNotes: '' })) : all);
}

export async function createStudent(req, res) {
  const { schoolId } = req.user;
  const b = req.body;
  const student = await withTransaction(async (db) => {
    if (b.status === 'ACTIF' && !b.overrideCapacity) await assertClassOpen(db, schoolId, b.classId);
    const yr = b.academicYear.split('-')[0];
    const n = await nextCounter(db, schoolId, `matricule:${yr}`);
    const s = await Students.insert(schoolId, { ...b, matricule: `MAT-${yr}-${String(n).padStart(3, '0')}` }, db);
    await recordEnrollment(db, schoolId, s);
    await logAudit(req.user, 'CREATION', 'Student', s.id, `Inscription élève : ${s.firstName} ${s.lastName} (${s.matricule})`, db);
    return s;
  });
  res.status(201).json(student);
}

export async function updateStudent(req, res) {
  const { schoolId } = req.user;
  const b = { ...req.body };
  delete b.matricule; // immuable
  delete b.overrideCapacity; // indicateur de requête, pas une colonne
  const student = await withTransaction(async (db) => {
    const cur = await Students.get(schoolId, req.params.id, db);
    if (!cur) throw new HttpError(404, 'Élève introuvable.');
    const next = { ...cur, ...b };
    if (!b.overrideCapacity && next.status === 'ACTIF' && (next.classId !== cur.classId || cur.status !== 'ACTIF')) await assertClassOpen(db, schoolId, next.classId, cur.id);
    const s = await Students.update(schoolId, cur.id, b, db);
    await recordEnrollment(db, schoolId, s);
    await logAudit(req.user, 'MODIFICATION', 'Student', s.id, `Mise à jour dossier de l'élève ${s.firstName} ${s.lastName}`, db);
    return s;
  });
  res.json(student);
}

/** Suppression logique (radiation) : l'historique scolaire est conservé. */
export async function deleteStudent(req, res) {
  const { schoolId } = req.user;
  const s = await Students.get(schoolId, req.params.id);
  if (!s) throw new HttpError(404, 'Élève non trouvé');
  await withTransaction(async (db) => {
    await Students.update(schoolId, s.id, { status: 'RADIE' }, db);
    await db.query("UPDATE enrollments SET status='RADIE' WHERE student_id=$1 AND school_id=$2 AND academic_year=$3", [s.id, schoolId, s.academicYear]);
    await logAudit(req.user, 'SUPPRESSION', 'Student', s.id, `Radiation (suppression logique) de l'élève ${s.firstName} ${s.lastName}`, db);
  });
  res.json({ message: `L'élève ${s.firstName} ${s.lastName} a été radié et son historique archivé.` });
}

export async function validatePreRegistration(req, res) {
  const { schoolId } = req.user;
  const student = await withTransaction(async (db) => {
    const cur = await Students.get(schoolId, req.params.id, db);
    if (!cur) throw new HttpError(404, 'Élève introuvable.');
    if (cur.status !== 'PRE_INSCRIPTION') throw new HttpError(409, "Ce dossier n'est pas une pré-inscription.");
    await assertClassOpen(db, schoolId, req.body.classId, cur.id);
    const s = await Students.update(schoolId, cur.id, { classId: req.body.classId, status: 'ACTIF' }, db);
    await recordEnrollment(db, schoolId, s);
    await logAudit(req.user, 'MODIFICATION', 'Student', s.id, `Validation de la pré-inscription de ${s.firstName} ${s.lastName} affecté en classe.`, db);
    return s;
  });
  res.json(student);
}

export async function listEnrollments(req, res) {
  res.json(await Enrollments.list(req.user.schoolId));
}
