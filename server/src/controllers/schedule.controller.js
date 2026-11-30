import { query, withTransaction } from '../config/db.js';
import { Schedule } from '../models/index.js';
import { HttpError } from '../utils.js';
import { logAudit } from '../services/audit.js';
import { findScheduleConflict } from '../services/schedule.js';
import { isManager } from '../config/roles.js';

export async function listSlots(req, res) {
  const { schoolId, role, id, linkedStudentId } = req.user;
  if (isManager(role)) return res.json(await Schedule.list(schoolId));
  if (role === 'TEACHER') return res.json(await Schedule.list(schoolId, { where: 'teacher_id = $2', params: [id] }));
  if (role === 'PARENT' || role === 'STUDENT') {
    return res.json(await Schedule.list(schoolId, {
      where: 'class_id = (SELECT class_id FROM students WHERE id = $2 AND school_id = $1)', params: [linkedStudentId || '00000000-0000-0000-0000-000000000000']
    }));
  }
  res.json([]);
}

async function validateAndLock(db, schoolId, slot, ignoreId) {
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`schedule:${schoolId}`]); // sérialise les écritures concurrentes de l'école
  const t = (await db.query("SELECT name FROM users WHERE id=$1 AND school_id=$2 AND role='TEACHER' AND is_active", [slot.teacherId, schoolId])).rows[0];
  if (!t) throw new HttpError(400, 'Enseignant introuvable dans votre établissement.');
  const r = (await db.query('SELECT name, is_available FROM rooms WHERE id=$1 AND school_id=$2', [slot.roomId, schoolId])).rows[0];
  if (!r) throw new HttpError(400, 'Salle introuvable dans votre établissement.');
  if (!r.is_available) throw new HttpError(409, `La salle ${r.name} est actuellement indisponible.`);
  const c = (await db.query('SELECT name FROM classes WHERE id=$1 AND school_id=$2', [slot.classId, schoolId])).rows[0];
  if (!c) throw new HttpError(400, 'Classe introuvable dans votre établissement.');
  const existing = await Schedule.list(schoolId, { where: 'day_of_week = $2 AND academic_year = $3', params: [slot.dayOfWeek, slot.academicYear], db });
  const msg = findScheduleConflict(existing, slot, { ignoreId, names: { teacher: t.name, room: r.name, class: c.name } });
  if (msg) throw new HttpError(409, msg);
}

export async function createSlot(req, res) {
  const { schoolId } = req.user;
  const slot = await withTransaction(async (db) => {
    await validateAndLock(db, schoolId, req.body, null);
    const s = await Schedule.insert(schoolId, req.body, db);
    await logAudit(req.user, 'CREATION', 'ScheduleSlot', s.id, `Créneau programmé : ${s.dayOfWeek} ${s.startTime}-${s.endTime}`, db);
    return s;
  });
  res.status(201).json(slot);
}

export async function updateSlot(req, res) {
  const { schoolId } = req.user;
  const slot = await withTransaction(async (db) => {
    const cur = await Schedule.get(schoolId, req.params.id, db);
    if (!cur) throw new HttpError(404, 'Créneau introuvable.');
    await validateAndLock(db, schoolId, { ...cur, ...req.body }, cur.id);
    const s = await Schedule.update(schoolId, cur.id, req.body, db);
    await logAudit(req.user, 'MODIFICATION', 'ScheduleSlot', s.id, `Mise à jour créneau ${s.dayOfWeek} ${s.startTime}-${s.endTime}`, db);
    return s;
  });
  res.json(slot);
}

export async function deleteSlot(req, res) {
  const ok = await Schedule.remove(req.user.schoolId, req.params.id);
  if (!ok) throw new HttpError(404, 'Créneau introuvable.');
  await logAudit(req.user, 'SUPPRESSION', 'ScheduleSlot', req.params.id, "Suppression d'un créneau d'emploi du temps");
  res.json({ message: 'Créneau supprimé.' });
}
