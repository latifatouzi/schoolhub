export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN', // administrateur d'une école (School Admin)
  DIRECTOR: 'DIRECTOR', // directeur : pilotage pédagogique et décisionnel (sans gestion des comptes)
  TEACHER: 'TEACHER',
  PARENT: 'PARENT',
  STUDENT: 'STUDENT',
  ACCOUNTANT: 'ACCOUNTANT'
};
export const SCHOOL_ROLES = ['ADMIN', 'DIRECTOR', 'TEACHER', 'PARENT', 'STUDENT', 'ACCOUNTANT'];
/** Rôles de direction : accès à tout le périmètre de l'école. */
export const MANAGERS = ['ADMIN', 'DIRECTOR'];
export const isManager = (role) => MANAGERS.includes(role);
