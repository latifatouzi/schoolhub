import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { HttpError } from '../utils.js';
import { logAudit } from '../services/audit.js';
import { revokeAllForUser } from '../services/tokens.js';
import { USER_SELECT, userToApi } from './users.controller.js';

const SCHOOL_SELECT = `
  SELECT s.*, 
    (SELECT count(*) FROM students st WHERE st.school_id=s.id AND st.status<>'RADIE')::int AS students_count,
    (SELECT count(*) FROM users u WHERE u.school_id=s.id AND u.role='TEACHER')::int AS teachers_count,
    (SELECT count(*) FROM users u WHERE u.school_id=s.id)::int AS users_count,
    (SELECT count(*) FROM classes c WHERE c.school_id=s.id)::int AS classes_count
  FROM schools s`;
const schoolToApi = (r) => ({
  id: r.id, name: r.name, address: r.address, email: r.email, phone: r.phone, managerName: r.manager_name,
  status: r.status, rejectionReason: r.rejection_reason, approvedAt: r.approved_at, createdAt: r.created_at,
  studentsCount: r.students_count, teachersCount: r.teachers_count, usersCount: r.users_count, classesCount: r.classes_count
});
const platformActor = (u) => ({ id: u.id, name: u.name, role: u.role, schoolId: null });

export async function stats(_req, res) {
  const t = (await query(`
    SELECT (SELECT count(*) FROM schools)::int AS schools,
           (SELECT count(*) FROM schools WHERE status='PENDING')::int AS pending,
           (SELECT count(*) FROM schools WHERE status='APPROVED')::int AS approved,
           (SELECT count(*) FROM schools WHERE status='REJECTED')::int AS rejected,
           (SELECT count(*) FROM schools WHERE status='SUSPENDED')::int AS suspended,
           (SELECT count(*) FROM students WHERE status<>'RADIE')::int AS students,
           (SELECT count(*) FROM users WHERE role='TEACHER')::int AS teachers,
           (SELECT count(*) FROM users WHERE role<>'SUPER_ADMIN')::int AS users`)).rows[0];
  const top = (await query(`${SCHOOL_SELECT} WHERE s.status='APPROVED' ORDER BY students_count DESC LIMIT 5`)).rows.map(schoolToApi);
  const recent = (await query(`${SCHOOL_SELECT} ORDER BY s.created_at DESC LIMIT 5`)).rows.map(schoolToApi);
  res.json({ totals: t, topSchools: top, recentSchools: recent });
}

export async function listSchools(req, res) {
  const { status, q } = req.query;
  const params = [];
  const where = [];
  if (status) { params.push(status); where.push(`s.status = $${params.length}`); }
  if (q) { params.push(`%${q}%`); where.push(`(s.name ILIKE $${params.length} OR s.email ILIKE $${params.length} OR s.manager_name ILIKE $${params.length})`); }
  const { rows } = await query(`${SCHOOL_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY s.created_at DESC`, params);
  res.json(rows.map(schoolToApi));
}

async function setStatus(req, res, status, { reason = null, from = null, label }) {
  const cur = (await query('SELECT id, name, status FROM schools WHERE id=$1', [req.params.id])).rows[0];
  if (!cur) throw new HttpError(404, 'Établissement introuvable.');
  if (from && !from.includes(cur.status)) throw new HttpError(409, `Action impossible : statut actuel « ${cur.status} ».`);
  await withTransaction(async (db) => {
    await db.query(
      `UPDATE schools SET status=$2, rejection_reason=$3, approved_at = CASE WHEN $2='APPROVED' THEN COALESCE(approved_at, now()) ELSE approved_at END, updated_at=now() WHERE id=$1`,
      [cur.id, status, reason]);
    await logAudit(platformActor(req.user), 'MODIFICATION', 'School', cur.id, `${label} : « ${cur.name} »${reason ? ' — ' + reason : ''}`, db);
    await db.query(`INSERT INTO audit_logs (school_id,user_id,user_name,user_role,action,entity,entity_id,details) VALUES ($1::uuid,$2::uuid,$3,$4,'MODIFICATION','School',$1::text,$5)`,
      [cur.id, req.user.id, req.user.name, req.user.role, `${label} par la plateforme`]);
  });
  const row = (await query(`${SCHOOL_SELECT} WHERE s.id=$1`, [cur.id])).rows[0];
  res.json(schoolToApi(row));
}
export const approveSchool = (req, res) => setStatus(req, res, 'APPROVED', { from: ['PENDING', 'REJECTED'], label: 'Établissement approuvé' });
export const rejectSchool = (req, res) => setStatus(req, res, 'REJECTED', { from: ['PENDING'], reason: req.body.reason || null, label: 'Demande refusée' });
export const suspendSchool = (req, res) => setStatus(req, res, 'SUSPENDED', { from: ['APPROVED'], label: 'Établissement désactivé' });
export const activateSchool = (req, res) => setStatus(req, res, 'APPROVED', { from: ['SUSPENDED'], label: 'Établissement réactivé' });

export async function deleteSchool(req, res) {
  const cur = (await query('SELECT id, name, status FROM schools WHERE id=$1', [req.params.id])).rows[0];
  if (!cur) throw new HttpError(404, 'Établissement introuvable.');
  if (cur.status === 'APPROVED') throw new HttpError(409, "Désactivez l'établissement avant de le supprimer définitivement.");
  await query('DELETE FROM schools WHERE id=$1', [cur.id]);
  await logAudit(platformActor(req.user), 'SUPPRESSION', 'School', cur.id, `Suppression définitive de « ${cur.name} »`);
  res.json({ message: 'Établissement supprimé.' });
}

export async function listPlatformUsers(req, res) {
  const { role, schoolId, q } = req.query;
  const params = [];
  const where = [];
  if (role) { params.push(role); where.push(`u.role = $${params.length}`); }
  if (schoolId) { params.push(schoolId); where.push(`u.school_id = $${params.length}`); }
  if (q) { params.push(`%${q}%`); where.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`); }
  const { rows } = await query(`${USER_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY s.name NULLS FIRST, u.role, u.name LIMIT 500`, params);
  res.json(rows.map(userToApi));
}

export async function setUserActive(req, res) {
  const target = (await query('SELECT id, role, name FROM users WHERE id=$1', [req.params.id])).rows[0];
  if (!target) throw new HttpError(404, 'Utilisateur introuvable.');
  if (target.id === req.user.id) throw new HttpError(400, 'Vous ne pouvez pas modifier votre propre statut.');
  await query('UPDATE users SET is_active=$2, updated_at=now() WHERE id=$1', [target.id, !!req.body.isActive]);
  if (!req.body.isActive) await revokeAllForUser(target.id);
  await logAudit(platformActor(req.user), 'MODIFICATION', 'User', target.id, `${req.body.isActive ? 'Activation' : 'Désactivation'} du compte ${target.name}`);
  res.json({ id: target.id, isActive: !!req.body.isActive });
}

export async function resetPlatformUserPassword(req, res) {
  const { rowCount } = await query('UPDATE users SET password_hash=$1, updated_at=now() WHERE id=$2',
    [await bcrypt.hash(req.body.password, env.bcryptRounds), req.params.id]);
  if (!rowCount) throw new HttpError(404, 'Utilisateur introuvable.');
  await revokeAllForUser(req.params.id);
  await logAudit(platformActor(req.user), 'MODIFICATION', 'User', req.params.id, 'Réinitialisation du mot de passe par le Super Admin');
  res.json({ message: 'Mot de passe réinitialisé.' });
}

/** Crée un administrateur supplémentaire pour une école. */
export async function createSchoolAdmin(req, res) {
  const school = (await query('SELECT id, name FROM schools WHERE id=$1', [req.params.id])).rows[0];
  if (!school) throw new HttpError(404, 'Établissement introuvable.');
  const b = req.body;
  if ((await query('SELECT 1 FROM users WHERE lower(email)=$1', [b.email])).rowCount) throw new HttpError(409, 'Cet email est déjà utilisé.');
  const r = await query(`INSERT INTO users (school_id,name,email,password_hash,role,phone) VALUES ($1,$2,$3,$4,'ADMIN',$5) RETURNING id`,
    [school.id, b.name, b.email, await bcrypt.hash(b.password, env.bcryptRounds), b.phone || null]);
  await logAudit(platformActor(req.user), 'CREATION', 'User', r.rows[0].id, `Création d'un administrateur pour « ${school.name} »`);
  res.status(201).json({ id: r.rows[0].id });
}

export async function platformAudit(_req, res) {
  const { rows } = await query(`SELECT a.*, s.name AS school_name FROM audit_logs a LEFT JOIN schools s ON s.id=a.school_id
    WHERE a.school_id IS NULL ORDER BY a.created_at DESC LIMIT 200`);
  res.json(rows.map((r) => ({ id: r.id, timestamp: r.created_at, userName: r.user_name, userRole: r.user_role, action: r.action, entity: r.entity, entityId: r.entity_id, details: r.details })));
}
