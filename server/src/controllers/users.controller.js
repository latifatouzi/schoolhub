import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { HttpError } from '../utils.js';
import { logAudit } from '../services/audit.js';
import { revokeAllForUser } from '../services/tokens.js';
import { teacherClassIds } from '../services/scope.js';

const USER_SELECT = `
  SELECT u.id, u.school_id, u.name, u.email, u.role, u.phone, u.avatar, u.linked_student_id, u.is_active,
         u.last_login_at, u.created_at, s.name AS school_name,
         COALESCE((SELECT array_agg(subject_id) FROM teacher_subjects WHERE teacher_id = u.id), '{}') AS assigned_subjects,
         COALESCE((SELECT array_agg(class_id)   FROM teacher_classes  WHERE teacher_id = u.id), '{}') AS assigned_classes
    FROM users u LEFT JOIN schools s ON s.id = u.school_id`;

const toApi = (r) => ({
  id: r.id, schoolId: r.school_id, schoolName: r.school_name, name: r.name, email: r.email, role: r.role,
  phone: r.phone, avatar: r.avatar, linkedStudentId: r.linked_student_id, isActive: r.is_active,
  lastLoginAt: r.last_login_at, createdAt: r.created_at,
  ...(r.role === 'TEACHER' ? { assignedSubjects: r.assigned_subjects, assignedClasses: r.assigned_classes } : {})
});

export async function serializeUser(id) {
  const { rows } = await query(`${USER_SELECT} WHERE u.id = $1`, [id]);
  return rows[0] ? toApi(rows[0]) : null;
}

async function setAssignments(db, schoolId, teacherId, subjects, classes) {
  if (subjects) {
    await db.query('DELETE FROM teacher_subjects WHERE teacher_id=$1 AND school_id=$2', [teacherId, schoolId]);
    for (const s of subjects) await db.query('INSERT INTO teacher_subjects (school_id, teacher_id, subject_id) VALUES ($1,$2,$3)', [schoolId, teacherId, s]);
  }
  if (classes) {
    await db.query('DELETE FROM teacher_classes WHERE teacher_id=$1 AND school_id=$2', [teacherId, schoolId]);
    for (const c of classes) await db.query('INSERT INTO teacher_classes (school_id, teacher_id, class_id) VALUES ($1,$2,$3)', [schoolId, teacherId, c]);
  }
}

// ----- ADMIN : gestion complète des comptes de son école ---------------
export async function listUsers(req, res) {
  const { rows } = await query(`${USER_SELECT} WHERE u.school_id = $1 ORDER BY u.role, u.name`, [req.user.schoolId]);
  res.json(rows.map(toApi));
}

export async function createUser(req, res) {
  const { schoolId } = req.user;
  const b = req.body;
  const id = await withTransaction(async (db) => {
    const dup = await db.query('SELECT 1 FROM users WHERE lower(email)=$1', [b.email]);
    if (dup.rowCount) throw new HttpError(409, 'Cet email est déjà utilisé.');
    const linked = (b.role === 'PARENT' || b.role === 'STUDENT') ? b.linkedStudentId || null : null;
    const r = await db.query(
      `INSERT INTO users (school_id, name, email, password_hash, role, phone, avatar, linked_student_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [schoolId, b.name, b.email, await bcrypt.hash(b.password, env.bcryptRounds), b.role, b.phone || null, b.avatar || null, linked]
    );
    if (b.role === 'TEACHER') await setAssignments(db, schoolId, r.rows[0].id, b.assignedSubjects || [], b.assignedClasses || []);
    await logAudit(req.user, 'CREATION', 'User', r.rows[0].id, `Création du compte ${b.role} : ${b.name} (${b.email})`, db);
    return r.rows[0].id;
  });
  res.status(201).json(await serializeUser(id));
}

export async function updateUser(req, res) {
  const { schoolId } = req.user;
  const b = req.body;
  const target = (await query('SELECT id, role FROM users WHERE id=$1 AND school_id=$2', [req.params.id, schoolId])).rows[0];
  if (!target) throw new HttpError(404, 'Utilisateur introuvable.');
  if (target.id === req.user.id && b.isActive === false) throw new HttpError(400, 'Vous ne pouvez pas désactiver votre propre compte.');
  await withTransaction(async (db) => {
    if (b.email) {
      const dup = await db.query('SELECT 1 FROM users WHERE lower(email)=$1 AND id<>$2', [b.email, target.id]);
      if (dup.rowCount) throw new HttpError(409, 'Cet email est déjà utilisé.');
    }
    await db.query(
      `UPDATE users SET name=COALESCE($3,name), email=COALESCE($4,email), phone=COALESCE($5,phone), avatar=COALESCE($6,avatar),
              is_active=COALESCE($7,is_active), linked_student_id=CASE WHEN $8::boolean THEN $9::uuid ELSE linked_student_id END,
              updated_at=now() WHERE id=$1 AND school_id=$2`,
      [target.id, schoolId, b.name ?? null, b.email ?? null, b.phone ?? null, b.avatar ?? null, b.isActive ?? null,
       b.linkedStudentId !== undefined, b.linkedStudentId || null]
    );
    if (target.role === 'TEACHER') await setAssignments(db, schoolId, target.id, b.assignedSubjects, b.assignedClasses);
    await logAudit(req.user, 'MODIFICATION', 'User', target.id, `Mise à jour du compte ${target.role}${b.isActive === false ? ' (désactivé)' : ''}`, db);
  });
  if (b.isActive === false) await revokeAllForUser(target.id);
  res.json(await serializeUser(target.id));
}

export async function resetUserPassword(req, res) {
  const { rowCount } = await query('UPDATE users SET password_hash=$1, updated_at=now() WHERE id=$2 AND school_id=$3',
    [await bcrypt.hash(req.body.password, env.bcryptRounds), req.params.id, req.user.schoolId]);
  if (!rowCount) throw new HttpError(404, 'Utilisateur introuvable.');
  await revokeAllForUser(req.params.id);
  await logAudit(req.user, 'MODIFICATION', 'User', req.params.id, 'Réinitialisation du mot de passe');
  res.json({ message: 'Mot de passe réinitialisé.' });
}

export async function deleteUser(req, res) {
  const { schoolId } = req.user;
  if (req.params.id === req.user.id) throw new HttpError(400, 'Vous ne pouvez pas supprimer votre propre compte.');
  const target = (await query('SELECT id, name, role FROM users WHERE id=$1 AND school_id=$2', [req.params.id, schoolId])).rows[0];
  if (!target) throw new HttpError(404, 'Utilisateur introuvable.');
  if (target.role === 'TEACHER') {
    const used = (await query(
      `SELECT (SELECT count(*) FROM schedule_slots WHERE teacher_id=$1)::int AS slots,
              (SELECT count(*) FROM homeworks WHERE teacher_id=$1)::int AS hw,
              (SELECT count(*) FROM classes WHERE main_teacher_id=$1)::int AS cls`, [target.id])).rows[0];
    if (used.slots || used.hw || used.cls) {
      throw new HttpError(409, `Suppression impossible : cet enseignant est lié à ${used.slots} cours, ${used.hw} devoir(s) et ${used.cls} classe(s). Désactivez son compte à la place.`);
    }
  }
  await query('DELETE FROM users WHERE id=$1 AND school_id=$2', [target.id, schoolId]);
  await logAudit(req.user, 'SUPPRESSION', 'User', target.id, `Suppression du compte ${target.role} : ${target.name}`);
  res.json({ message: 'Compte supprimé.' });
}

// ----- Annuaire (tous rôles) : uniquement les contacts autorisés ---------
export async function directory(req, res) {
  const u = req.user;
  const { rows } = await query(`${USER_SELECT} WHERE u.school_id = $1 AND u.is_active ORDER BY u.name`, [u.schoolId]);
  let list = rows;
  if (u.role === 'TEACHER') {
    // un enseignant ne voit que les parents des élèves de ses classes
    const classIds = await teacherClassIds(u.schoolId, u.id);
    const st = await query('SELECT id FROM students WHERE school_id=$1 AND class_id = ANY($2::uuid[])', [u.schoolId, classIds]);
    const ids = new Set(st.rows.map((s) => s.id));
    list = rows.filter((r) => r.role === 'PARENT' && ids.has(r.linked_student_id));
  } else if (u.role === 'PARENT') list = rows.filter((r) => r.role === 'TEACHER' || r.role === 'ADMIN' || r.role === 'DIRECTOR');
  else if (u.role === 'ACCOUNTANT') list = rows.filter((r) => r.role === 'PARENT');
  else if (u.role === 'STUDENT') list = rows.filter((r) => r.role === 'ADMIN' || r.role === 'DIRECTOR');
  else list = rows.filter((r) => r.id !== u.id);
  // Données minimales : jamais d'email/téléphone via l'annuaire pour les non-admins
  res.json(list.map((r) => {
    const a = toApi(r);
    return u.role === 'ADMIN' || u.role === 'DIRECTOR' ? a : { id: a.id, name: a.name, role: a.role, avatar: a.avatar, linkedStudentId: a.linkedStudentId,
      ...(a.assignedClasses ? { assignedClasses: a.assignedClasses, assignedSubjects: a.assignedSubjects } : {}) };
  }));
}

/** Liste des enseignants (nom seulement) : nécessaire aux écrans classes / emploi du temps pour tous les rôles. */
export async function teachers(req, res) {
  const { rows } = await query(`${USER_SELECT} WHERE u.school_id = $1 AND u.role='TEACHER' AND u.is_active ORDER BY u.name`, [req.user.schoolId]);
  res.json(rows.map((r) => ({ id: r.id, name: r.name, role: r.role, avatar: r.avatar, assignedSubjects: r.assigned_subjects, assignedClasses: r.assigned_classes })));
}
export { toApi as userToApi, USER_SELECT };
