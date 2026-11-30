import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate, requireRole, requireTenant } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import * as S from '../middlewares/schemas.js';
import { asyncHandler as h } from '../utils.js';
import * as auth from '../controllers/auth.controller.js';
import * as sa from '../controllers/superadmin.controller.js';
import * as school from '../controllers/school.controller.js';
import * as users from '../controllers/users.controller.js';
import * as acad from '../controllers/academics.controller.js';
import * as stu from '../controllers/students.controller.js';
import * as sch from '../controllers/schedule.controller.js';
import * as rec from '../controllers/records.controller.js';
import * as fin from '../controllers/finance.controller.js';
import * as hw from '../controllers/homework.controller.js';
import * as msg from '../controllers/messaging.controller.js';
import * as cal from '../controllers/calendar.controller.js';
import * as bi from '../controllers/bi.controller.js';
import { HttpError } from '../utils.js';

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const checkId = (_req, _res, next, id) => (UUID.test(id) ? next() : next(new HttpError(400, 'Identifiant invalide.')));
router.param('id', checkId);

// Seuls les ÉCHECS comptent : une classe entière peut se connecter depuis la même IP, mais pas deviner un mot de passe.
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false,
  message: { message: 'Trop de tentatives. Réessayez dans quelques minutes.' } });

router.get('/health', (_req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

// ---------- Authentification (public) ----------
router.post('/auth/register-school', authLimiter, validate(S.registerSchool), h(auth.registerSchool));
router.post('/auth/login', authLimiter, validate(S.login), h(auth.login));
router.post('/auth/refresh', validate(S.refresh), h(auth.refresh));
router.post('/auth/logout', h(auth.logout));

// ---------- Tout ce qui suit exige un jeton valide ----------
router.use(authenticate);
router.get('/auth/me', h(auth.me));
router.post('/auth/change-password', validate(S.changePassword), h(auth.changePassword));

// ---------- Super Admin (plateforme) ----------
const SA = Router();
SA.param('id', checkId);
SA.use(requireRole('SUPER_ADMIN'));
SA.get('/stats', h(sa.stats));
SA.get('/schools', h(sa.listSchools));
SA.patch('/schools/:id/approve', h(sa.approveSchool));
SA.patch('/schools/:id/reject', validate(S.rejectSchool), h(sa.rejectSchool));
SA.patch('/schools/:id/suspend', h(sa.suspendSchool));
SA.patch('/schools/:id/activate', h(sa.activateSchool));
SA.delete('/schools/:id', h(sa.deleteSchool));
SA.post('/schools/:id/admins', validate(S.superAdminCreate), h(sa.createSchoolAdmin));
SA.get('/users', h(sa.listPlatformUsers));
SA.patch('/users/:id/active', h(sa.setUserActive));
SA.post('/users/:id/reset-password', validate(S.resetPassword), h(sa.resetPlatformUserPassword));
SA.get('/audit', h(sa.platformAudit));
router.use('/superadmin', SA);

// ---------- Espace école (isolation par school_id issu du jeton) ----------
const T = Router();
T.param('id', checkId);
T.use(requireTenant);
const ADMIN = requireRole('ADMIN');                                  // comptes & paramètres de l'école
const DIR = requireRole('ADMIN', 'DIRECTOR');                         // direction (admin + directeur)
const ADMIN_ACC = requireRole('ADMIN', 'DIRECTOR', 'ACCOUNTANT');
const ADMIN_TEA = requireRole('ADMIN', 'DIRECTOR', 'TEACHER');
const FIN_WRITE = requireRole('ADMIN', 'ACCOUNTANT');

T.get('/school', h(school.getProfile));
T.put('/school', ADMIN, validate(S.schoolProfile), h(school.updateProfile));
T.get('/school/stats', DIR, h(school.stats));

T.get('/users/directory', h(users.directory));
T.get('/users/teachers', h(users.teachers));
T.get('/users', DIR, h(users.listUsers));
T.post('/users', ADMIN, validate(S.userCreate), h(users.createUser));
T.put('/users/:id', ADMIN, validate(S.userUpdate), h(users.updateUser));
T.post('/users/:id/reset-password', ADMIN, validate(S.resetPassword), h(users.resetUserPassword));
T.delete('/users/:id', ADMIN, h(users.deleteUser));

T.get('/classes', h(acad.listClasses));
T.post('/classes', DIR, validate(S.classBody), h(acad.createClass));
T.put('/classes/:id', DIR, validate(S.classBody.partial()), h(acad.updateClass));
T.delete('/classes/:id', DIR, h(acad.deleteClass));
T.get('/subjects', h(acad.listSubjects));
T.post('/subjects', DIR, validate(S.subjectBody), h(acad.createSubject));
T.put('/subjects/:id', DIR, validate(S.subjectBody.partial()), h(acad.updateSubject));
T.delete('/subjects/:id', DIR, h(acad.deleteSubject));
T.get('/rooms', h(acad.listRooms));
T.post('/rooms', DIR, validate(S.roomBody), h(acad.createRoom));
T.put('/rooms/:id', DIR, validate(S.roomBody.partial()), h(acad.updateRoom));
T.delete('/rooms/:id', DIR, h(acad.deleteRoom));

T.get('/students', h(stu.listStudents));
T.post('/students', ADMIN_ACC, validate(S.studentBody), h(stu.createStudent));
T.put('/students/:id', ADMIN_ACC, validate(S.studentBody.partial()), h(stu.updateStudent));
T.patch('/students/:id/validate', ADMIN_ACC, validate(S.validatePre), h(stu.validatePreRegistration));
T.delete('/students/:id', ADMIN_ACC, h(stu.deleteStudent));
T.get('/enrollments', ADMIN_ACC, h(stu.listEnrollments));

T.get('/schedule', h(sch.listSlots));
T.post('/schedule', DIR, validate(S.slotBody), h(sch.createSlot));
T.put('/schedule/:id', DIR, validate(S.slotBody.partial()), h(sch.updateSlot));
T.delete('/schedule/:id', DIR, h(sch.deleteSlot));

T.get('/grades', h(rec.listGrades));
T.post('/grades', ADMIN_TEA, validate(S.gradeBody), h(rec.createGrade));
T.put('/grades/:id', ADMIN_TEA, validate(S.gradeBody.partial()), h(rec.updateGrade));
T.delete('/grades/:id', ADMIN_TEA, h(rec.deleteGrade));

T.get('/absences', h(rec.listAbsences));
T.post('/absences', ADMIN_TEA, validate(S.absenceBody), h(rec.createAbsence));
T.patch('/absences/:id/justify', requireRole('PARENT'), validate(S.justifyBody), h(rec.justifyAbsence));
T.patch('/absences/:id/validate', ADMIN_TEA, validate(S.validateAbsenceBody), h(rec.validateAbsence));
T.delete('/absences/:id', ADMIN_TEA, h(rec.deleteAbsence));

T.get('/finance/fee-plan', requireRole('ADMIN', 'DIRECTOR', 'ACCOUNTANT', 'PARENT'), h(fin.getFeePlan));
T.put('/finance/fee-plan', FIN_WRITE, validate(S.feePlanBody), h(fin.upsertFeePlan));
T.get('/payments', h(fin.listPayments));
T.post('/payments', FIN_WRITE, validate(S.paymentBody), h(fin.createPayment));
T.put('/payments/:id', FIN_WRITE, validate(S.paymentBody.partial()), h(fin.updatePayment));
T.delete('/payments/:id', FIN_WRITE, h(fin.deletePayment));

T.get('/homeworks', h(hw.listHomeworks));
T.post('/homeworks', ADMIN_TEA, validate(S.homeworkBody), h(hw.createHomework));
T.put('/homeworks/:id', ADMIN_TEA, validate(S.homeworkBody.partial()), h(hw.updateHomework));
T.delete('/homeworks/:id', ADMIN_TEA, h(hw.deleteHomework));
T.patch('/homeworks/:id/correction', ADMIN_TEA, validate(S.correctionBody), h(hw.publishCorrection));
T.post('/homeworks/:id/submit', requireRole('STUDENT'), validate(S.submissionBody), h(hw.submitHomework));
T.get('/submissions', h(hw.listSubmissions));
T.patch('/submissions/:id/grade', ADMIN_TEA, validate(S.gradeSubmissionBody), h(hw.gradeSubmission));
T.patch('/submissions/:id/acknowledge', requireRole('PARENT'), h(hw.acknowledgeSubmission));

T.get('/messages', h(msg.listMessages));
T.post('/messages', validate(S.messageBody), h(msg.sendMessage));
T.post('/messages/access-log', validate(S.conversationAccess), h(msg.logAccess));
T.delete('/messages/:id', h(msg.deleteDraft));
T.patch('/messages/:id/hide', h(msg.hideMessage));
T.patch('/messages/:id/read', h(msg.markRead));
T.get('/announcements', h(msg.listAnnouncements));
T.post('/announcements', DIR, validate(S.announcementBody), h(msg.createAnnouncement));
T.post('/announcements/:id/correct', DIR, validate(S.correctiveBody), h(msg.correctAnnouncement));

// Contrôles, devoirs surveillés, examens, oraux (dates des évaluations)
T.get('/evaluations', h(cal.listEvaluations));
T.post('/evaluations', ADMIN_TEA, validate(S.evaluationBody), h(cal.createEvaluation));
T.put('/evaluations/:id', ADMIN_TEA, validate(S.evaluationBody.partial()), h(cal.updateEvaluation));
T.delete('/evaluations/:id', ADMIN_TEA, h(cal.deleteEvaluation));

// Calendrier scolaire : événements + vue agrégée de toutes les échéances
T.get('/events', h(cal.listEvents));
T.post('/events', DIR, validate(S.eventBody), h(cal.createEvent));
T.put('/events/:id', DIR, validate(S.eventBody.innerType().partial()), h(cal.updateEvent));
T.delete('/events/:id', DIR, h(cal.deleteEvent));
T.get('/calendar', h(cal.calendar));

// Business Intelligence & aide à la décision (direction ; comptable : tableau financier)
T.get('/bi/:name', requireRole('ADMIN', 'DIRECTOR', 'ACCOUNTANT'), h(bi.dashboard));

T.get('/audit', ADMIN_ACC, h(msg.listAudit));
T.get('/notifications', ADMIN_ACC, h(msg.listNotifications));
router.use(T);

export default router;
