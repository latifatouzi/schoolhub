import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { HttpError } from '../utils.js';
import { issueTokens, consumeRefreshToken, revokeRefreshToken, revokeAllForUser } from '../services/tokens.js';
import { logAudit } from '../services/audit.js';
import { serializeUser } from './users.controller.js';

const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

const SCHOOL_MESSAGES = {
  PENDING: "Votre établissement est en attente d'approbation par l'administration de la plateforme.",
  REJECTED: "La demande d'inscription de votre établissement a été refusée.",
  SUSPENDED: 'Votre établissement est actuellement désactivé. Contactez l’administration de la plateforme.'
};

export async function registerSchool(req, res) {
  const { schoolName, address, email, phone, managerName, password } = req.body;
  const hash = await bcrypt.hash(password, env.bcryptRounds);
  await withTransaction(async (db) => {
    const dup = await db.query('SELECT 1 FROM users WHERE lower(email)=$1 UNION SELECT 1 FROM schools WHERE lower(email)=$1', [email]);
    if (dup.rowCount) throw new HttpError(409, 'Cet email est déjà utilisé.');
    const school = (await db.query(
      `INSERT INTO schools (name, address, email, phone, manager_name, status) VALUES ($1,$2,$3,$4,$5,'PENDING') RETURNING id`,
      [schoolName, address, email, phone, managerName]
    )).rows[0];
    const admin = (await db.query(
      `INSERT INTO users (school_id, name, email, password_hash, role, phone) VALUES ($1,$2,$3,$4,'ADMIN',$5) RETURNING id`,
      [school.id, managerName, email, hash, phone]
    )).rows[0];
    await logAudit({ schoolId: school.id, id: admin.id, name: managerName, role: 'ADMIN' }, 'CREATION', 'School', school.id,
      `Demande d'inscription de l'établissement « ${schoolName} » (statut PENDING)`, db);
  });
  res.status(201).json({ message: "Demande enregistrée. Vous pourrez vous connecter dès que le Super Admin aura approuvé votre établissement." });
}

export async function login(req, res) {
  const { email, password } = req.body;
  const { rows } = await query(
    `SELECT u.*, s.status AS school_status FROM users u LEFT JOIN schools s ON s.id = u.school_id WHERE lower(u.email) = $1`, [email]
  );
  const u = rows[0];
  const ok = await bcrypt.compare(password, u ? u.password_hash : DUMMY_HASH);
  if (!u || !ok) throw new HttpError(401, 'Email ou mot de passe incorrect.');
  if (!u.is_active) throw new HttpError(403, 'Ce compte est désactivé.');
  if (u.role !== 'SUPER_ADMIN' && u.school_status !== 'APPROVED') {
    throw new HttpError(403, SCHOOL_MESSAGES[u.school_status] || 'Établissement inactif.', { code: 'SCHOOL_' + u.school_status, schoolStatus: u.school_status });
  }
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
  const tokens = await issueTokens(u, req.headers['user-agent'] || '');
  res.json({ ...tokens, user: await serializeUser(u.id) });
}

export async function refresh(req, res) {
  const userId = await consumeRefreshToken(req.body.refreshToken);
  if (!userId) throw new HttpError(401, 'Session expirée, veuillez vous reconnecter.');
  const { rows } = await query(
    `SELECT u.*, s.status AS school_status FROM users u LEFT JOIN schools s ON s.id=u.school_id WHERE u.id=$1`, [userId]);
  const u = rows[0];
  if (!u || !u.is_active || (u.role !== 'SUPER_ADMIN' && u.school_status !== 'APPROVED')) throw new HttpError(401, 'Compte inactif.');
  res.json(await issueTokens(u, req.headers['user-agent'] || ''));
}

export async function logout(req, res) {
  if (req.body?.refreshToken) await revokeRefreshToken(req.body.refreshToken);
  res.json({ message: 'Déconnecté.' });
}

export async function me(req, res) {
  res.json({ user: await serializeUser(req.user.id) });
}

export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  const { rows } = await query('SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
  if (!(await bcrypt.compare(currentPassword, rows[0].password_hash))) throw new HttpError(400, 'Mot de passe actuel incorrect.');
  await query('UPDATE users SET password_hash=$1, updated_at=now() WHERE id=$2', [await bcrypt.hash(newPassword, env.bcryptRounds), req.user.id]);
  await revokeAllForUser(req.user.id);
  const tokens = await issueTokens(req.user);
  res.json({ message: 'Mot de passe modifié.', ...tokens });
}
