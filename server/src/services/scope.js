import { query } from '../config/db.js';
import { isManager } from '../config/roles.js';

/** Classes d'un enseignant : affectées, titulaire, ou présentes dans son emploi du temps. */
export async function teacherClassIds(schoolId, teacherId) {
  const { rows } = await query(
    `SELECT class_id AS id FROM teacher_classes WHERE school_id=$1 AND teacher_id=$2
     UNION SELECT id FROM classes WHERE school_id=$1 AND main_teacher_id=$2
     UNION SELECT class_id FROM schedule_slots WHERE school_id=$1 AND teacher_id=$2`,
    [schoolId, teacherId]
  );
  return rows.map((r) => r.id);
}

/**
 * Élèves visibles pour l'utilisateur :
 *   null  => tous (ADMIN, DIRECTOR, ACCOUNTANT) ; tableau => liste restreinte (TEACHER, PARENT, STUDENT).
 */
export async function visibleStudentIds(user) {
  if (isManager(user.role) || user.role === 'ACCOUNTANT') return null;
  if (user.role === 'PARENT' || user.role === 'STUDENT') return user.linkedStudentId ? [user.linkedStudentId] : [];
  if (user.role === 'TEACHER') {
    const classIds = await teacherClassIds(user.schoolId, user.id);
    if (!classIds.length) return [];
    const { rows } = await query('SELECT id FROM students WHERE school_id=$1 AND class_id = ANY($2::uuid[])', [user.schoolId, classIds]);
    return rows.map((r) => r.id);
  }
  return [];
}

export async function assertStudentVisible(user, studentId) {
  const ids = await visibleStudentIds(user);
  return ids === null || ids.includes(studentId);
}

/** Classes visibles : null => toutes (direction, comptable) ; sinon liste restreinte. */
export async function visibleClassIds(user) {
  if (isManager(user.role) || user.role === 'ACCOUNTANT') return null;
  if (user.role === 'TEACHER') return teacherClassIds(user.schoolId, user.id);
  if (user.role === 'PARENT' || user.role === 'STUDENT') {
    if (!user.linkedStudentId) return [];
    const { rows } = await query('SELECT class_id FROM students WHERE id=$1 AND school_id=$2 AND class_id IS NOT NULL', [user.linkedStudentId, user.schoolId]);
    return rows.map((r) => r.class_id);
  }
  return [];
}
