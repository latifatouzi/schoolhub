// Contrôles / devoirs surveillés / examens / oraux programmés + calendrier scolaire.
// Toutes les requêtes filtrent sur school_id (issu du jeton) et sur le périmètre du rôle.
import { query } from '../config/db.js';
import { Evaluations, SchoolEvents } from '../models/index.js';
import { HttpError } from '../utils.js';
import { logAudit, notify } from '../services/audit.js';
import { teacherClassIds, visibleClassIds } from '../services/scope.js';
import { isManager } from '../config/roles.js';

export const EVAL_LABELS = {
  CONTROLE: 'Contrôle', DEVOIR_SURVEILLE: 'Devoir surveillé', EXAMEN: 'Examen', ORAL: 'Oral', ORAL_SYNTHESE: 'Oral de synthèse'
};

async function assertRefs(schoolId, b) {
  const r = (await query(
    `SELECT (SELECT name FROM classes WHERE id=$2 AND school_id=$1) AS cls,
            (SELECT name FROM subjects WHERE id=$3 AND school_id=$1) AS sub`, [schoolId, b.classId, b.subjectId])).rows[0];
  if (!r.cls) throw new HttpError(400, 'Classe introuvable dans votre établissement.');
  if (!r.sub) throw new HttpError(400, 'Matière introuvable dans votre établissement.');
  if (b.teacherId && !(await query("SELECT 1 FROM users WHERE id=$1 AND school_id=$2 AND role='TEACHER'", [b.teacherId, schoolId])).rowCount)
    throw new HttpError(400, 'Enseignant introuvable dans votre établissement.');
  if (b.roomId && !(await query('SELECT 1 FROM rooms WHERE id=$1 AND school_id=$2', [b.roomId, schoolId])).rowCount)
    throw new HttpError(400, 'Salle introuvable dans votre établissement.');
  return r;
}

/** Une même classe ne peut pas avoir deux évaluations au même moment ; une salle non plus. */
async function assertNoClash(schoolId, b, ignoreId = null) {
  if (!b.startTime) return;
  const { rows } = await query(
    `SELECT e.title, e.start_time, e.duration_minutes, c.name AS cls FROM evaluations e JOIN classes c ON c.id=e.class_id
      WHERE e.school_id=$1 AND e.eval_date=$2 AND e.start_time IS NOT NULL AND e.id <> COALESCE($3::uuid,'00000000-0000-0000-0000-000000000000')
        AND (e.class_id=$4 OR ($5::uuid IS NOT NULL AND e.room_id=$5))`,
    [schoolId, b.date, ignoreId, b.classId, b.roomId || null]);
  const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const s = toMin(b.startTime), e = s + Number(b.durationMinutes || 60);
  const clash = rows.find((r) => { const rs = toMin(r.start_time); return rs < e && rs + r.duration_minutes > s; });
  if (clash) throw new HttpError(409, `Conflit : « ${clash.title} » (${clash.cls}) est déjà programmé à ${clash.start_time} ce jour-là.`);
}

async function assertTeacherClass(user, classId) {
  if (user.role !== 'TEACHER') return;
  if (!(await teacherClassIds(user.schoolId, user.id)).includes(classId)) throw new HttpError(403, 'Cette classe ne fait pas partie de vos classes.');
}

async function ownedEvaluation(req) {
  const ev = await Evaluations.get(req.user.schoolId, req.params.id);
  if (!ev) throw new HttpError(404, 'Évaluation introuvable.');
  if (req.user.role === 'TEACHER') await assertTeacherClass(req.user, ev.classId);
  return ev;
}

export async function listEvaluations(req, res) {
  const cls = await visibleClassIds(req.user);
  const { schoolId } = req.user;
  if (cls === null) return res.json(await Evaluations.list(schoolId));
  if (!cls.length) return res.json([]);
  res.json(await Evaluations.list(schoolId, { where: 'class_id = ANY($2::uuid[])', params: [cls] }));
}

export async function createEvaluation(req, res) {
  const { schoolId } = req.user;
  const b = { ...req.body };
  await assertTeacherClass(req.user, b.classId);
  if (req.user.role === 'TEACHER') b.teacherId = req.user.id;
  const meta = await assertRefs(schoolId, b);
  await assertNoClash(schoolId, b);
  const ev = await Evaluations.insert(schoolId, b);
  await notify(schoolId, { recipientName: `Classe ${meta.cls}`, recipientContact: `Élèves et parents de ${meta.cls}`, type: 'EVALUATION', channel: 'Push PWA',
    summary: `${EVAL_LABELS[ev.evalType]} programmé en ${meta.sub} : « ${ev.title} » le ${ev.date}${ev.startTime ? ' à ' + ev.startTime : ''}.` });
  await logAudit(req.user, 'CREATION', 'Evaluation', ev.id, `${EVAL_LABELS[ev.evalType]} « ${ev.title} » programmé le ${ev.date} (${meta.cls})`);
  res.status(201).json(ev);
}

export async function updateEvaluation(req, res) {
  const cur = await ownedEvaluation(req);
  const next = { ...cur, ...req.body };
  if (req.user.role === 'TEACHER') { await assertTeacherClass(req.user, next.classId); next.teacherId = cur.teacherId || req.user.id; }
  const meta = await assertRefs(req.user.schoolId, next);
  await assertNoClash(req.user.schoolId, next, cur.id);
  const { teacherId, ...rest } = req.body;
  const ev = await Evaluations.update(req.user.schoolId, cur.id, req.user.role === 'TEACHER' ? rest : req.body);
  if (cur.date !== ev.date || cur.startTime !== ev.startTime) {
    await notify(req.user.schoolId, { recipientName: `Classe ${meta.cls}`, recipientContact: `Élèves et parents de ${meta.cls}`, type: 'EVALUATION', channel: 'Push PWA',
      summary: `Changement de date : « ${ev.title} » est déplacé au ${ev.date}${ev.startTime ? ' à ' + ev.startTime : ''}.` });
  }
  await logAudit(req.user, 'MODIFICATION', 'Evaluation', ev.id, `Modification de l'évaluation « ${ev.title} » (${cur.date} → ${ev.date})`);
  res.json(ev);
}

export async function deleteEvaluation(req, res) {
  const cur = await ownedEvaluation(req);
  await Evaluations.remove(req.user.schoolId, cur.id);
  await logAudit(req.user, 'SUPPRESSION', 'Evaluation', cur.id, `Suppression de l'évaluation « ${cur.title} » du ${cur.date}`);
  res.json({ message: 'Évaluation supprimée.' });
}

// ---------------- Événements du calendrier (vacances, réunions, sorties…) ----------------
export async function listEvents(req, res) {
  const cls = await visibleClassIds(req.user);
  if (cls === null || req.user.role === 'TEACHER') return res.json(await SchoolEvents.list(req.user.schoolId));
  res.json(await SchoolEvents.list(req.user.schoolId, { where: '(class_id IS NULL OR class_id = ANY($2::uuid[]))', params: [cls] }));
}
const eventData = (b) => ({ ...b, endDate: b.endDate || b.startDate });
export async function createEvent(req, res) {
  const b = eventData(req.body);
  if (b.classId && !(await query('SELECT 1 FROM classes WHERE id=$1 AND school_id=$2', [b.classId, req.user.schoolId])).rowCount)
    throw new HttpError(400, 'Classe introuvable dans votre établissement.');
  const ev = await SchoolEvents.insert(req.user.schoolId, b);
  await notify(req.user.schoolId, { recipientName: 'Communauté scolaire', recipientContact: 'Tous', type: 'EVENEMENT', channel: 'Push PWA',
    summary: `Calendrier : « ${ev.title} » du ${ev.startDate}${ev.endDate !== ev.startDate ? ' au ' + ev.endDate : ''}.` });
  await logAudit(req.user, 'CREATION', 'SchoolEvent', ev.id, `Ajout au calendrier : « ${ev.title} » (${ev.startDate})`);
  res.status(201).json(ev);
}
export async function updateEvent(req, res) {
  const cur = await SchoolEvents.get(req.user.schoolId, req.params.id);
  if (!cur) throw new HttpError(404, 'Événement introuvable.');
  const b = eventData({ ...cur, ...req.body });
  if (b.endDate < b.startDate) throw new HttpError(400, 'La date de fin doit suivre la date de début.');
  const ev = await SchoolEvents.update(req.user.schoolId, cur.id, { ...req.body, endDate: b.endDate });
  await logAudit(req.user, 'MODIFICATION', 'SchoolEvent', ev.id, `Modification de l'événement « ${ev.title} »`);
  res.json(ev);
}
export async function deleteEvent(req, res) {
  const cur = await SchoolEvents.get(req.user.schoolId, req.params.id);
  if (!cur) throw new HttpError(404, 'Événement introuvable.');
  await SchoolEvents.remove(req.user.schoolId, cur.id);
  await logAudit(req.user, 'SUPPRESSION', 'SchoolEvent', cur.id, `Suppression de l'événement « ${cur.title} »`);
  res.json({ message: 'Événement supprimé.' });
}

// ---------------- Calendrier agrégé ----------------
/**
 * GET /calendar?from=AAAA-MM-JJ&to=AAAA-MM-JJ[&classId=…]
 * Réunit en une seule liste : devoirs à rendre, contrôles / DS / examens / oraux, événements de l'école.
 */
export async function calendar(req, res) {
  const { schoolId } = req.user;
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const today = new Date();
  const from = re.test(req.query.from || '') ? req.query.from : new Date(today.getFullYear(), today.getMonth() - 1, 1).toISOString().slice(0, 10);
  const to = re.test(req.query.to || '') ? req.query.to : new Date(today.getFullYear(), today.getMonth() + 3, 0).toISOString().slice(0, 10);
  let cls = await visibleClassIds(req.user);
  if (req.query.classId) {
    const wanted = String(req.query.classId);
    if (cls !== null && !cls.includes(wanted)) return res.json([]);
    cls = [wanted];
  }
  const hasCls = cls !== null;
  if (hasCls && !cls.length) {
    // pas de classe (ex. compte sans élève lié) : seulement les événements généraux
    const evs = (await query(`SELECT * FROM school_events WHERE school_id=$1 AND class_id IS NULL AND start_date <= $3 AND end_date >= $2`, [schoolId, from, to])).rows;
    return res.json(evs.map((e) => ({ id: e.id, source: 'EVENEMENT', type: e.event_type, title: e.title, start: e.start_date, end: e.end_date, description: e.description })));
  }
  const p = hasCls ? [schoolId, from, to, cls] : [schoolId, from, to];
  const fc = (col) => (hasCls ? ` AND ${col} = ANY($4::uuid[])` : '');
  const teacherOnly = req.user.role === 'TEACHER' && !req.query.classId;
  const [hw, ev, sc] = await Promise.all([
    query(`SELECT h.id, h.title, h.due_date, h.description, c.name AS cls, c.id AS class_id, s.name AS sub, s.color
             FROM homeworks h JOIN classes c ON c.id=h.class_id JOIN subjects s ON s.id=h.subject_id
            WHERE h.school_id=$1 AND h.due_date BETWEEN $2 AND $3${fc('h.class_id')}`, p),
    query(`SELECT e.*, c.name AS cls, s.name AS sub, s.color, r.name AS room FROM evaluations e
             JOIN classes c ON c.id=e.class_id JOIN subjects s ON s.id=e.subject_id LEFT JOIN rooms r ON r.id=e.room_id
            WHERE e.school_id=$1 AND e.eval_date BETWEEN $2 AND $3${fc('e.class_id')}`, p),
    // Un enseignant voit tous les événements de l'école ; parent / élève : école + classe de l'enfant
    query(`SELECT se.*, c.name AS cls FROM school_events se LEFT JOIN classes c ON c.id=se.class_id
            WHERE se.school_id=$1 AND se.start_date <= $3 AND se.end_date >= $2
              ${hasCls && !teacherOnly ? 'AND (se.class_id IS NULL OR se.class_id = ANY($4::uuid[]))' : ''}`, hasCls && !teacherOnly ? p : p.slice(0, 3))
  ]);
  const out = [
    ...hw.rows.map((h) => ({ id: h.id, source: 'DEVOIR', type: 'DEVOIR', title: h.title, start: h.due_date, end: h.due_date,
      classId: h.class_id, className: h.cls, subject: h.sub, color: h.color, description: h.description })),
    ...ev.rows.map((e) => ({ id: e.id, source: 'EVALUATION', type: e.eval_type, title: e.title, start: e.eval_date, end: e.eval_date,
      startTime: e.start_time, durationMinutes: e.duration_minutes, classId: e.class_id, className: e.cls, subject: e.sub,
      color: e.color, room: e.room, description: e.description })),
    ...sc.rows.map((e) => ({ id: e.id, source: 'EVENEMENT', type: e.event_type, title: e.title, start: e.start_date, end: e.end_date,
      classId: e.class_id, className: e.cls, description: e.description }))
  ].sort((a, b) => String(a.start).localeCompare(String(b.start)) || String(a.startTime || '').localeCompare(String(b.startTime || '')));
  res.json(out);
}

export const canManageEvents = (role) => isManager(role);
