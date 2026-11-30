import { z } from 'zod';

const str = (max = 200) => z.string().trim().min(1, 'Champ obligatoire').max(max);
const optStr = (max = 500) => z.string().trim().max(max).optional().nullable().or(z.literal(''));
const uuid = z.string().uuid('Identifiant invalide');
const optUuid = uuid.optional().nullable().or(z.literal(''));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure attendue au format HH:MM');
const year = z.string().regex(/^\d{4}-\d{4}$/, 'Année scolaire attendue (ex. 2025-2026)');
const email = z.string().trim().toLowerCase().email('Email invalide').max(200);
export const password = z.string().min(8, '8 caractères minimum')
  .regex(/[a-z]/, 'Au moins une minuscule').regex(/[A-Z]/, 'Au moins une majuscule').regex(/\d/, 'Au moins un chiffre');
const phone = z.string().trim().min(6, 'Téléphone invalide').max(30);

export const registerSchool = z.object({
  schoolName: str(), address: str(300), email, phone, managerName: str(), password, confirmPassword: z.string()
}).refine((d) => d.password === d.confirmPassword, { path: ['confirmPassword'], message: 'Les mots de passe ne correspondent pas' });

export const login = z.object({ email, password: z.string().min(1, 'Mot de passe requis') });
export const refresh = z.object({ refreshToken: z.string().min(20) });
export const changePassword = z.object({ currentPassword: z.string().min(1), newPassword: password });

export const schoolProfile = z.object({ name: str(), address: str(300), email, phone, managerName: str() }).partial();
export const rejectSchool = z.object({ reason: optStr(500) });

export const userCreate = z.object({
  name: str(), email, password, phone: optStr(30),
  role: z.enum(['ADMIN', 'DIRECTOR', 'TEACHER', 'PARENT', 'STUDENT', 'ACCOUNTANT']),
  linkedStudentId: optUuid,
  assignedSubjects: z.array(uuid).optional(), assignedClasses: z.array(uuid).optional(),
  avatar: optStr(500)
});
export const userUpdate = z.object({
  name: str(), email, phone: optStr(30), avatar: optStr(500), isActive: z.boolean(),
  linkedStudentId: optUuid, assignedSubjects: z.array(uuid), assignedClasses: z.array(uuid)
}).partial();
export const resetPassword = z.object({ password });

export const superAdminCreate = z.object({ name: str(), email, password, phone: optStr(30) });

export const classBody = z.object({
  name: str(), level: str(30), section: str(10).default('A'), maxCapacity: z.coerce.number().int().min(1).max(500),
  academicYear: year, mainTeacherId: optUuid
});
export const subjectBody = z.object({ name: str(), coefficient: z.coerce.number().positive().max(20), level: str(30).default('Tous'), color: optStr(20) });
export const roomBody = z.object({
  name: str(), capacity: z.coerce.number().int().min(1).max(1000), type: str(30), isAvailable: z.boolean().default(true)
});

export const studentBody = z.object({
  firstName: str(), lastName: str(), birthDate: date.optional().nullable().or(z.literal('')),
  gender: z.enum(['M', 'F']), photoUrl: optStr(500), academicYear: year, classId: optUuid,
  parentName: optStr(), parentEmail: optStr(200), parentPhone: optStr(30), address: optStr(300), medicalNotes: optStr(1000),
  registrationDate: date.optional(), status: z.enum(['ACTIF', 'PRE_INSCRIPTION', 'RADIE']).default('ACTIF'),
  overrideCapacity: z.boolean().optional() // confirmation explicite d'un dépassement de capacité
});
export const validatePre = z.object({ classId: uuid });

export const slotBody = z.object({
  academicYear: year, classId: uuid, subjectId: uuid, teacherId: uuid, roomId: uuid,
  dayOfWeek: z.enum(['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']), startTime: time, endTime: time
});

const term = z.enum(['Trimestre 1', 'Trimestre 2', 'Trimestre 3']);
export const gradeBody = z.object({
  studentId: uuid, subjectId: uuid, classId: optUuid, term, academicYear: year,
  examType: z.enum(['Contrôle Continu', 'Examen Trimestriel']), score: z.coerce.number().min(0).max(20),
  coefficient: z.coerce.number().positive().max(20), date: date.optional(), comment: optStr(500)
});

export const absenceBody = z.object({
  studentId: uuid, date, durationHours: z.coerce.number().positive().max(24), academicYear: year
});
export const justifyBody = z.object({ reason: str(500) });
export const validateAbsenceBody = z.object({ justified: z.boolean() });

export const feePlanBody = z.object({
  academicYear: year, registrationFee: z.coerce.number().min(0), term1Fee: z.coerce.number().min(0),
  term2Fee: z.coerce.number().min(0), term3Fee: z.coerce.number().min(0)
});
export const paymentBody = z.object({
  studentId: uuid, academicYear: year, amount: z.coerce.number().positive().max(10000000), paymentDate: date.optional(),
  paymentMethod: z.enum(['Espèces', 'Virement bancaire', 'Chèque', 'Mobile Money']),
  tranche: z.enum(['Frais Inscription', 'Trimestre 1', 'Trimestre 2', 'Trimestre 3', 'Autre']),
  status: z.enum(['PAYE', 'ANNULE']).default('PAYE'), notes: optStr(500)
});

export const homeworkBody = z.object({
  title: str(), description: z.string().trim().max(5000).default(''), subjectId: uuid, classId: uuid,
  teacherId: optUuid, dueDate: date, academicYear: year, attachments: z.array(z.string().max(300)).max(20).optional(),
  maxScore: z.coerce.number().positive().max(1000).default(20)
});
export const submissionBody = z.object({ content: z.string().trim().max(10000).default(''), fileName: optStr(300) });
export const gradeSubmissionBody = z.object({ score: z.coerce.number().min(0), feedback: z.string().trim().max(2000).default('') });
export const correctionBody = z.object({ correctionFileName: str(300) });

export const messageBody = z.object({
  recipientId: uuid, subject: str(300), body: z.string().trim().min(1).max(10000),
  studentId: optUuid, isDraft: z.boolean().default(false), attachments: z.array(z.string().max(300)).max(10).optional()
});
export const announcementBody = z.object({
  title: str(300), content: z.string().trim().min(1).max(10000), targetRole: z.enum(['ALL', 'PARENTS', 'TEACHERS', 'STUDENTS'])
});
export const correctiveBody = z.object({ title: str(300), content: z.string().trim().min(1).max(10000) });
export const conversationAccess = z.object({ info: str(500) });

// ---------- Contrôles / examens programmés et calendrier scolaire ----------
export const evaluationBody = z.object({
  title: str(200),
  evalType: z.enum(['CONTROLE', 'DEVOIR_SURVEILLE', 'EXAMEN', 'ORAL', 'ORAL_SYNTHESE']),
  classId: uuid, subjectId: uuid, teacherId: optUuid, roomId: optUuid,
  date, startTime: time.optional().nullable().or(z.literal('')),
  durationMinutes: z.coerce.number().int().min(5).max(600).default(60),
  term, academicYear: year, description: z.string().trim().max(2000).default('')
});
export const eventBody = z.object({
  title: str(200),
  eventType: z.enum(['VACANCES', 'FERIE', 'REUNION', 'SORTIE', 'EVENEMENT']),
  startDate: date, endDate: date.optional().nullable().or(z.literal('')), classId: optUuid,
  academicYear: year, description: z.string().trim().max(2000).default('')
}).refine((d) => !d.endDate || d.endDate >= d.startDate, { path: ['endDate'], message: 'La date de fin doit suivre la date de début' });
