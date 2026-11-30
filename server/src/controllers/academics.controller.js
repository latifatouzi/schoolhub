import { query } from '../config/db.js';
import { Classes, Subjects, Rooms } from '../models/index.js';
import { HttpError } from '../utils.js';
import { logAudit } from '../services/audit.js';

async function assertTeacher(schoolId, id) {
  if (!id) return;
  const r = await query("SELECT 1 FROM users WHERE id=$1 AND school_id=$2 AND role='TEACHER'", [id, schoolId]);
  if (!r.rowCount) throw new HttpError(400, "L'enseignant titulaire sélectionné est introuvable dans votre établissement.");
}

// ---------------- Classes ----------------
export const listClasses = async (req, res) => res.json(await Classes.list(req.user.schoolId));
export async function createClass(req, res) {
  await assertTeacher(req.user.schoolId, req.body.mainTeacherId);
  const c = await Classes.insert(req.user.schoolId, req.body);
  await logAudit(req.user, 'CREATION', 'ClassRoom', c.id, `Création classe : ${c.name} (${c.academicYear})`);
  res.status(201).json(c);
}
export async function updateClass(req, res) {
  await assertTeacher(req.user.schoolId, req.body.mainTeacherId);
  const c = await Classes.update(req.user.schoolId, req.params.id, req.body);
  if (!c) throw new HttpError(404, 'Classe introuvable.');
  await logAudit(req.user, 'MODIFICATION', 'ClassRoom', c.id, `Modification classe ${c.name}`);
  res.json(c);
}
export async function deleteClass(req, res) {
  const { schoolId } = req.user;
  const c = await Classes.get(schoolId, req.params.id);
  if (!c) throw new HttpError(404, 'Classe introuvable.');
  const n = (await query("SELECT count(*)::int AS n FROM students WHERE school_id=$1 AND class_id=$2 AND status='ACTIF'", [schoolId, c.id])).rows[0].n;
  if (n > 0) throw new HttpError(409, `Suppression impossible : cette classe contient ${n} élève(s) actif(s). Veuillez d'abord réaffecter les élèves.`);
  await Classes.remove(schoolId, c.id);
  await logAudit(req.user, 'SUPPRESSION', 'ClassRoom', c.id, `Suppression classe ${c.name}`);
  res.json({ message: 'Classe supprimée avec succès.' });
}

// ---------------- Matières ----------------
export const listSubjects = async (req, res) => res.json(await Subjects.list(req.user.schoolId));
export async function createSubject(req, res) {
  const s = await Subjects.insert(req.user.schoolId, req.body);
  await logAudit(req.user, 'CREATION', 'Subject', s.id, `Ajout matière ${s.name} (coeff ${s.coefficient})`);
  res.status(201).json(s);
}
export async function updateSubject(req, res) {
  const s = await Subjects.update(req.user.schoolId, req.params.id, req.body);
  if (!s) throw new HttpError(404, 'Matière introuvable.');
  await logAudit(req.user, 'MODIFICATION', 'Subject', s.id, `Mise à jour matière ${s.name}`);
  res.json(s);
}
export async function deleteSubject(req, res) {
  const { schoolId } = req.user;
  const s = await Subjects.get(schoolId, req.params.id);
  if (!s) throw new HttpError(404, 'Matière introuvable.');
  const n = (await query('SELECT count(*)::int AS n FROM grades WHERE school_id=$1 AND subject_id=$2', [schoolId, s.id])).rows[0].n;
  if (n > 0) throw new HttpError(409, `Suppression refusée : ${n} note(s) sont déjà enregistrées pour cette matière.`);
  const links = (await query(`SELECT (SELECT count(*) FROM schedule_slots WHERE subject_id=$1)::int + (SELECT count(*) FROM homeworks WHERE subject_id=$1)::int AS n`, [s.id])).rows[0].n;
  if (links > 0) throw new HttpError(409, `Suppression refusée : cette matière est utilisée dans ${links} cours/devoir(s).`);
  await Subjects.remove(schoolId, s.id);
  await logAudit(req.user, 'SUPPRESSION', 'Subject', s.id, `Suppression matière ${s.name}`);
  res.json({ message: 'Matière supprimée avec succès.' });
}

// ---------------- Salles ----------------
export const listRooms = async (req, res) => res.json(await Rooms.list(req.user.schoolId));
export async function createRoom(req, res) {
  const r = await Rooms.insert(req.user.schoolId, req.body);
  await logAudit(req.user, 'CREATION', 'Room', r.id, `Ajout salle ${r.name} (capacité ${r.capacity})`);
  res.status(201).json(r);
}
export async function updateRoom(req, res) {
  const r = await Rooms.update(req.user.schoolId, req.params.id, req.body);
  if (!r) throw new HttpError(404, 'Salle introuvable.');
  await logAudit(req.user, 'MODIFICATION', 'Room', r.id, `Mise à jour salle ${r.name}`);
  res.json(r);
}
export async function deleteRoom(req, res) {
  const { schoolId } = req.user;
  const r = await Rooms.get(schoolId, req.params.id);
  if (!r) throw new HttpError(404, 'Salle introuvable.');
  const n = (await query('SELECT count(*)::int AS n FROM schedule_slots WHERE school_id=$1 AND room_id=$2', [schoolId, r.id])).rows[0].n;
  if (n > 0) throw new HttpError(409, `Suppression impossible : cette salle est affectée à ${n} cours dans l'emploi du temps.`);
  await Rooms.remove(schoolId, r.id);
  await logAudit(req.user, 'SUPPRESSION', 'Room', r.id, `Suppression salle ${r.name}`);
  res.json({ message: 'Salle supprimée avec succès.' });
}
