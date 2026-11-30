import { query } from '../config/db.js';
import { HttpError } from '../utils.js';
import { logAudit } from '../services/audit.js';

const toApi = (s) => ({ id: s.id, name: s.name, address: s.address, email: s.email, phone: s.phone, managerName: s.manager_name, status: s.status, createdAt: s.created_at });

export async function getProfile(req, res) {
  const { rows } = await query('SELECT * FROM schools WHERE id=$1', [req.user.schoolId]);
  res.json(toApi(rows[0]));
}

export async function updateProfile(req, res) {
  const b = req.body;
  if (b.email) {
    const dup = await query('SELECT 1 FROM schools WHERE lower(email)=$1 AND id<>$2', [b.email, req.user.schoolId]);
    if (dup.rowCount) throw new HttpError(409, 'Cet email est déjà utilisé par un autre établissement.');
  }
  const { rows } = await query(
    `UPDATE schools SET name=COALESCE($2,name), address=COALESCE($3,address), email=COALESCE($4,email),
            phone=COALESCE($5,phone), manager_name=COALESCE($6,manager_name), updated_at=now() WHERE id=$1 RETURNING *`,
    [req.user.schoolId, b.name ?? null, b.address ?? null, b.email ?? null, b.phone ?? null, b.managerName ?? null]);
  await logAudit(req.user, 'MODIFICATION', 'School', req.user.schoolId, "Mise à jour des informations de l'établissement");
  res.json(toApi(rows[0]));
}

export async function stats(req, res) {
  const id = req.user.schoolId;
  const one = (await query(`
    SELECT (SELECT count(*) FROM students WHERE school_id=$1 AND status='ACTIF')::int AS students,
           (SELECT count(*) FROM students WHERE school_id=$1 AND status='PRE_INSCRIPTION')::int AS pre_registrations,
           (SELECT count(*) FROM users WHERE school_id=$1 AND role='TEACHER' AND is_active)::int AS teachers,
           (SELECT count(*) FROM users WHERE school_id=$1 AND role='PARENT')::int AS parents,
           (SELECT count(*) FROM classes WHERE school_id=$1)::int AS classes,
           (SELECT count(*) FROM subjects WHERE school_id=$1)::int AS subjects,
           (SELECT COALESCE(sum(amount),0) FROM payments WHERE school_id=$1 AND status='PAYE')::float AS revenue,
           (SELECT count(*) FROM absences WHERE school_id=$1 AND status='NON_JUSTIFIEE')::int AS unjustified_absences`, [id])).rows[0];
  const byClass = (await query(
    `SELECT c.id, c.name, c.max_capacity, count(s.id) FILTER (WHERE s.status='ACTIF')::int AS students
       FROM classes c LEFT JOIN students s ON s.class_id=c.id AND s.school_id=c.school_id
      WHERE c.school_id=$1 GROUP BY c.id ORDER BY c.name`, [id])).rows;
  res.json({
    students: one.students, preRegistrations: one.pre_registrations, teachers: one.teachers, parents: one.parents,
    classes: one.classes, subjects: one.subjects, revenue: one.revenue, unjustifiedAbsences: one.unjustified_absences,
    byClass: byClass.map((c) => ({ id: c.id, name: c.name, maxCapacity: c.max_capacity, students: c.students }))
  });
}
