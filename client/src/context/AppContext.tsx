import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User, Student, ClassRoom, Subject, Room, ScheduleSlot, Grade, Absence, PaymentFeePlan, Payment, Homework,
  HomeworkSubmission, Message, Announcement, AuditLog, NotificationLog, School
} from '../types';
import { api, errorMessage, nullToUndef } from '../services/api';
import { toast } from '../components/ui/Toast';
import { useAuth } from './AuthContext';

/**
 * Contexte de l'espace école.
 * Toutes les données viennent de l'API (PostgreSQL) ; chaque écriture est envoyée au serveur, qui applique
 * les règles métier et l'isolation par école, puis les collections concernées sont rechargées.
 * Les fonctions d'écriture sont ASYNCHRONES et ne rejettent jamais : elles affichent l'erreur et renvoient un résultat.
 */
type Term = 'Trimestre 1' | 'Trimestre 2' | 'Trimestre 3';
export interface ActionResult { success: boolean; message?: string; error?: string }
type Key = 'classes' | 'subjects' | 'rooms' | 'students' | 'schedule' | 'grades' | 'absences' | 'payments' | 'homeworks' |
  'submissions' | 'messages' | 'announcements' | 'auditLogs' | 'notifications' | 'users' | 'feePlan' | 'school';

interface AppContextType {
  currentUser: User;
  academicYear: string;
  setAcademicYear: (year: string) => void;
  availableYears: string[];
  loading: boolean;
  school: School | null;
  reloadAll: () => Promise<void>;

  users: User[];
  classes: ClassRoom[];
  subjects: Subject[];
  rooms: Room[];
  students: Student[];
  schedule: ScheduleSlot[];
  grades: Grade[];
  absences: Absence[];
  feePlan: PaymentFeePlan;
  payments: Payment[];
  homeworks: Homework[];
  submissions: HomeworkSubmission[];
  messages: Message[];
  announcements: Announcement[];
  auditLogs: AuditLog[];
  notifications: NotificationLog[];

  addStudent: (student: Omit<Student, 'id' | 'matricule'>) => Promise<Student | null>;
  updateStudent: (student: Student) => Promise<ActionResult>;
  deleteStudent: (id: string) => Promise<ActionResult>;
  validatePreRegistration: (id: string, classId: string) => Promise<ActionResult>;

  addClass: (cls: Omit<ClassRoom, 'id'>) => Promise<ClassRoom | null>;
  updateClass: (cls: ClassRoom) => Promise<ActionResult>;
  deleteClass: (id: string) => Promise<ActionResult>;
  addSubject: (sub: Omit<Subject, 'id'>) => Promise<Subject | null>;
  updateSubject: (sub: Subject) => Promise<ActionResult>;
  deleteSubject: (id: string) => Promise<ActionResult>;
  addRoom: (rm: Omit<Room, 'id'>) => Promise<Room | null>;
  updateRoom: (rm: Room) => Promise<ActionResult>;
  deleteRoom: (id: string) => Promise<ActionResult>;

  addScheduleSlot: (slot: Omit<ScheduleSlot, 'id'>) => Promise<ActionResult>;
  updateScheduleSlot: (slot: ScheduleSlot) => Promise<ActionResult>;
  deleteScheduleSlot: (id: string) => Promise<ActionResult>;

  addGrade: (grd: Omit<Grade, 'id'>) => Promise<ActionResult>;
  updateGrade: (grd: Grade) => Promise<ActionResult>;
  deleteGrade: (id: string) => Promise<ActionResult>;
  calculateStudentAverages: (studentId: string, term: Term) => {
    subjectAverages: { subject: Subject; avg: number; count: number }[];
    generalAverage: number;
    totalCoefficients: number;
  };

  addAbsence: (abs: Omit<Absence, 'id'>) => Promise<ActionResult>;
  justifyAbsence: (id: string, reason: string) => Promise<ActionResult>;
  validateAbsence: (id: string, justified: boolean) => Promise<ActionResult>;
  deleteAbsence: (id: string) => Promise<ActionResult>;

  recordPayment: (payment: Omit<Payment, 'id' | 'receiptNumber' | 'pdfGenerated'>) => Promise<Payment | null>;
  updatePayment: (pay: Payment) => Promise<ActionResult>;
  deletePayment: (id: string) => Promise<ActionResult>;
  saveFeePlan: (plan: Omit<PaymentFeePlan, 'id' | 'totalAnnual'>) => Promise<ActionResult>;
  getStudentFinancialBalance: (studentId: string) => {
    totalDue: number; totalPaid: number; remaining: number; status: 'A_JOUR' | 'PARTIEL' | 'EN_RETARD';
  };

  addHomework: (hw: Omit<Homework, 'id'>) => Promise<Homework | null>;
  updateHomework: (hw: Homework) => Promise<ActionResult>;
  deleteHomework: (id: string) => Promise<ActionResult>;
  submitHomework: (submission: Omit<HomeworkSubmission, 'id' | 'submittedAt' | 'isLate' | 'parentAcknowledged'>) => Promise<ActionResult>;
  gradeSubmission: (id: string, score: number, feedback: string) => Promise<ActionResult>;
  acknowledgeHomeworkByParent: (submissionId: string) => Promise<ActionResult>;
  publishCorrection: (homeworkId: string, correctionFileName: string) => Promise<ActionResult>;

  sendMessage: (msg: {
    recipientId: string; subject: string; body: string; studentId?: string; isDraft?: boolean; attachments?: string[];
  }) => Promise<ActionResult>;
  deleteDraft: (id: string) => Promise<ActionResult>;
  hideMessageForRecipient: (id: string) => Promise<ActionResult>;
  publishAnnouncement: (ann: Omit<Announcement, 'id' | 'publishedAt' | 'authorName'>) => Promise<ActionResult>;
  publishCorrectiveAnnouncement: (originalId: string, newTitle: string, newContent: string) => Promise<ActionResult>;
  logConversationAccess: (conversationInfo: string) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const EMPTY_PLAN = (year: string): PaymentFeePlan => ({ id: '', academicYear: year, registrationFee: 0, term1Fee: 0, term2Fee: 0, term3Fee: 0, totalAnnual: 0 });
const NIL = (v: unknown) => (v === '' ? null : v);

/** Année scolaire courante (septembre → août). */
function currentSchoolYear(): string {
  const d = new Date();
  const y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${y + 1}`;
}

const mapStudent = (s: Student): Student => {
  const c = nullToUndef(s) as Student;
  return { ...c, photoUrl: c.photoUrl || '', birthDate: c.birthDate || '', parentName: c.parentName || '', parentEmail: c.parentEmail || '',
    parentPhone: c.parentPhone || '', address: c.address || '', medicalNotes: c.medicalNotes || '', classId: c.classId || '' };
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const currentUser = user as unknown as User;
  const role = currentUser.role;
  const isFinance = role === 'ADMIN' || role === 'DIRECTOR' || role === 'ACCOUNTANT';

  const [academicYear, setAcademicYear] = useState<string>(currentSchoolYear());
  const yearTouched = useRef(false);
  const [loading, setLoading] = useState(true);

  const [school, setSchool] = useState<School | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [schedule, setSchedule] = useState<ScheduleSlot[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [feePlan, setFeePlan] = useState<PaymentFeePlan>(EMPTY_PLAN(currentSchoolYear()));
  const [payments, setPayments] = useState<Payment[]>([]);
  const [homeworks, setHomeworks] = useState<Homework[]>([]);
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationLog[]>([]);

  const get = async <T,>(url: string, params?: Record<string, string>): Promise<T> => nullToUndef((await api.get<T>(url, { params })).data);

  const loaders: Record<Key, () => Promise<void>> = {
    school: async () => setSchool(await get('/school')),
    classes: async () => setClasses(await get('/classes')),
    subjects: async () => setSubjects(await get('/subjects')),
    rooms: async () => setRooms(await get('/rooms')),
    students: async () => setStudents(((await api.get<Student[]>('/students')).data).map(mapStudent)),
    schedule: async () => setSchedule(await get('/schedule')),
    // Notes, absences et paiements : seulement l'année affichée (réponses légères, même après plusieurs années d'historique)
    grades: async () => setGrades(await get('/grades', { academicYear })),
    absences: async () => setAbsences(await get('/absences', { academicYear })),
    payments: async () => setPayments(await get('/payments', { academicYear })),
    homeworks: async () => setHomeworks(await get('/homeworks')),
    submissions: async () => setSubmissions(await get('/submissions')),
    messages: async () => setMessages(await get('/messages')),
    announcements: async () => setAnnouncements(await get('/announcements')),
    auditLogs: async () => (isFinance ? setAuditLogs(await get('/audit')) : undefined),
    notifications: async () => (isFinance ? setNotifications(await get('/notifications')) : undefined),
    feePlan: async () => {
      if (role === 'ADMIN' || role === 'DIRECTOR' || role === 'ACCOUNTANT' || role === 'PARENT') setFeePlan(await get('/finance/fee-plan', { academicYear }));
      else setFeePlan(EMPTY_PLAN(academicYear));
    },
    users: async () => {
      const [directory, teachers] = await Promise.all([
        role === 'ADMIN' || role === 'DIRECTOR' ? get<User[]>('/users') : get<User[]>('/users/directory'),
        get<User[]>('/users/teachers')
      ]);
      const map = new Map<string, User>();
      [...teachers, ...directory, currentUser].forEach((u) => map.set(u.id, { ...map.get(u.id), ...u } as User));
      setUsers([...map.values()]);
    }
  };

  const reload = useCallback(async (keys: Key[]) => {
    await Promise.all(keys.map((k) => loaders[k]().catch((e) => toast.error(`Chargement impossible (${k}) : ${errorMessage(e)}`))));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [academicYear, role, currentUser.id]);

  const ALL: Key[] = ['school', 'classes', 'subjects', 'rooms', 'students', 'schedule', 'grades', 'absences', 'payments', 'homeworks',
    'submissions', 'messages', 'announcements', 'auditLogs', 'notifications', 'users', 'feePlan'];

  const reloadAll = useCallback(() => reload(ALL), [reload]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setLoading(true); reloadAll().finally(() => setLoading(false)); }, [currentUser.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!loading) void reload(['feePlan', 'grades', 'absences', 'payments']); }, [academicYear]); // eslint-disable-line react-hooks/exhaustive-deps

  // Si l'année scolaire "calendaire" est vide mais que l'école a des classes, on se cale sur la plus récente.
  useEffect(() => {
    if (yearTouched.current || !classes.length || classes.some((c) => c.academicYear === academicYear)) return;
    setAcademicYear([...classes.map((c) => c.academicYear)].sort().pop() as string);
  }, [classes, academicYear]);

  const changeYear = (y: string) => { yearTouched.current = true; setAcademicYear(y); };
  const availableYears = useMemo(
    () => [...new Set(['2024-2025', '2025-2026', '2026-2027', currentSchoolYear(), ...classes.map((c) => c.academicYear)])].sort(),
    [classes]
  );

  // ---------------- Aide aux écritures ----------------
  async function run<T>(call: () => Promise<T>, keys: Key[], okMessage?: string): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
    try {
      const data = await call();
      await reload([...new Set<Key>([...keys, 'auditLogs', 'notifications'])]);
      if (okMessage) toast.success(okMessage);
      return { ok: true, data };
    } catch (e) {
      return { ok: false, error: errorMessage(e) };
    }
  }
  const asResult = (r: { ok: true; data: unknown } | { ok: false; error: string }, message?: string, silent = false): ActionResult => {
    if (r.ok) return { success: true, message: message ?? ((r.data as { message?: string })?.message) };
    if (!silent) toast.error(r.error);
    return { success: false, error: r.error, message: r.error };
  };
  const strip = <T extends { id: string }>(o: T) => { const { id, ...rest } = o; return rest; };

  // ---------------- Élèves ----------------
  const addStudent: AppContextType['addStudent'] = async (st) => {
    const r = await run(async () => (await api.post<Student>('/students', st)).data, ['students'], 'Élève inscrit avec succès.');
    if (!r.ok) { toast.error(r.error); return null; }
    return mapStudent(r.data);
  };
  const updateStudent: AppContextType['updateStudent'] = async (st) => {
    const { id, matricule, ...body } = st;
    return asResult(await run(() => api.put(`/students/${id}`, body), ['students'], 'Dossier élève mis à jour.'));
  };
  const deleteStudent: AppContextType['deleteStudent'] = async (id) =>
    asResult(await run(async () => (await api.delete(`/students/${id}`)).data, ['students']), undefined, true);
  const validatePreRegistration: AppContextType['validatePreRegistration'] = async (id, classId) =>
    asResult(await run(() => api.patch(`/students/${id}/validate`, { classId }), ['students'], 'Pré-inscription validée.'));

  // ---------------- Classes / matières / salles ----------------
  const create = <T,>(url: string, keys: Key[], msg: string) => async (body: unknown): Promise<T | null> => {
    const r = await run(async () => (await api.post<T>(url, body)).data, keys, msg);
    if (!r.ok) { toast.error(r.error); return null; }
    return nullToUndef(r.data);
  };
  const update = (url: string, keys: Key[], msg: string) => async (o: { id: string }): Promise<ActionResult> =>
    asResult(await run(() => api.put(`${url}/${o.id}`, strip(o)), keys, msg));
  const remove = (url: string, keys: Key[]) => async (id: string): Promise<ActionResult> =>
    asResult(await run(async () => (await api.delete(`${url}/${id}`)).data, keys), undefined, true);

  const addClass = create<ClassRoom>('/classes', ['classes'], 'Classe créée.');
  const updateClass = update('/classes', ['classes'], 'Classe mise à jour.');
  const deleteClass = remove('/classes', ['classes', 'students', 'schedule']);
  const addSubject = create<Subject>('/subjects', ['subjects'], 'Matière ajoutée.');
  const updateSubject = update('/subjects', ['subjects'], 'Matière mise à jour.');
  const deleteSubject = remove('/subjects', ['subjects']);
  const addRoom = create<Room>('/rooms', ['rooms'], 'Salle ajoutée.');
  const updateRoom = update('/rooms', ['rooms'], 'Salle mise à jour.');
  const deleteRoom = remove('/rooms', ['rooms']);

  // ---------------- Emploi du temps (conflits vérifiés par le serveur) ----------------
  const addScheduleSlot: AppContextType['addScheduleSlot'] = async (slot) =>
    asResult(await run(() => api.post('/schedule', slot), ['schedule'], 'Créneau programmé.'), undefined, true);
  const updateScheduleSlot: AppContextType['updateScheduleSlot'] = async (slot) =>
    asResult(await run(() => api.put(`/schedule/${slot.id}`, strip(slot)), ['schedule'], 'Créneau mis à jour.'), undefined, true);
  const deleteScheduleSlot: AppContextType['deleteScheduleSlot'] = async (id) =>
    asResult(await run(async () => (await api.delete(`/schedule/${id}`)).data, ['schedule'], 'Créneau supprimé.'));

  // ---------------- Notes ----------------
  const addGrade: AppContextType['addGrade'] = async (g) => asResult(await run(() => api.post('/grades', { ...g, classId: NIL(g.classId) }), ['grades'], 'Note enregistrée.'));
  const updateGrade: AppContextType['updateGrade'] = async (g) => asResult(await run(() => api.put(`/grades/${g.id}`, strip(g)), ['grades'], 'Note mise à jour.'));
  const deleteGrade: AppContextType['deleteGrade'] = async (id) => asResult(await run(async () => (await api.delete(`/grades/${id}`)).data, ['grades'], 'Note supprimée.'));

  const calculateStudentAverages: AppContextType['calculateStudentAverages'] = (studentId, term) => {
    const sg = grades.filter((g) => g.studentId === studentId && g.term === term && g.academicYear === academicYear);
    const map: Record<string, { w: number; c: number; n: number }> = {};
    sg.forEach((g) => { const m = (map[g.subjectId] ||= { w: 0, c: 0, n: 0 }); m.w += g.score * g.coefficient; m.c += g.coefficient; m.n += 1; });
    const subjectAverages = subjects
      .map((subject) => ({ subject, avg: map[subject.id]?.c ? Number((map[subject.id].w / map[subject.id].c).toFixed(2)) : 0, count: map[subject.id]?.n || 0 }))
      .filter((i) => i.count > 0);
    const totalCoefficients = subjectAverages.reduce((a, i) => a + i.subject.coefficient, 0);
    const generalAverage = totalCoefficients > 0 ? Number((subjectAverages.reduce((a, i) => a + i.avg * i.subject.coefficient, 0) / totalCoefficients).toFixed(2)) : 0;
    return { subjectAverages, generalAverage, totalCoefficients };
  };

  // ---------------- Absences ----------------
  const addAbsence: AppContextType['addAbsence'] = async (a) =>
    asResult(await run(() => api.post('/absences', { studentId: a.studentId, date: a.date, durationHours: a.durationHours, academicYear: a.academicYear }), ['absences'], 'Absence enregistrée.'));
  const justifyAbsence: AppContextType['justifyAbsence'] = async (id, reason) =>
    asResult(await run(() => api.patch(`/absences/${id}/justify`, { reason }), ['absences'], 'Justification transmise à la direction.'));
  const validateAbsence: AppContextType['validateAbsence'] = async (id, justified) =>
    asResult(await run(() => api.patch(`/absences/${id}/validate`, { justified }), ['absences'], justified ? 'Absence justifiée.' : 'Justification rejetée.'));
  const deleteAbsence: AppContextType['deleteAbsence'] = async (id) =>
    asResult(await run(async () => (await api.delete(`/absences/${id}`)).data, ['absences'], 'Absence supprimée.'));

  // ---------------- Finances ----------------
  const recordPayment: AppContextType['recordPayment'] = async (p) => {
    const r = await run(async () => (await api.post<Payment>('/payments', p)).data, ['payments', 'messages'], 'Paiement enregistré, reçu émis et parent notifié.');
    if (!r.ok) { toast.error(r.error); return null; }
    return nullToUndef(r.data);
  };
  const updatePayment: AppContextType['updatePayment'] = async (p) => asResult(await run(() => api.put(`/payments/${p.id}`, strip(p)), ['payments'], 'Paiement mis à jour.'));
  const deletePayment: AppContextType['deletePayment'] = async (id) => asResult(await run(async () => (await api.delete(`/payments/${id}`)).data, ['payments'], 'Paiement supprimé.'));
  const saveFeePlan: AppContextType['saveFeePlan'] = async (plan) => asResult(await run(() => api.put('/finance/fee-plan', plan), ['feePlan'], 'Barème de frais enregistré.'));

  const getStudentFinancialBalance: AppContextType['getStudentFinancialBalance'] = (studentId) => {
    const totalPaid = payments.filter((p) => p.studentId === studentId && p.academicYear === academicYear && p.status === 'PAYE').reduce((a, p) => a + p.amount, 0);
    const totalDue = feePlan.totalAnnual;
    const remaining = Math.max(0, totalDue - totalPaid);
    return { totalDue, totalPaid, remaining, status: remaining === 0 && totalDue > 0 ? 'A_JOUR' : totalPaid > 0 ? 'PARTIEL' : 'EN_RETARD' };
  };

  // ---------------- Devoirs ----------------
  const addHomework: AppContextType['addHomework'] = async (hw) => {
    const r = await run(async () => (await api.post<Homework>('/homeworks', hw)).data, ['homeworks'], 'Devoir publié.');
    if (!r.ok) { toast.error(r.error); return null; }
    return nullToUndef(r.data);
  };
  const updateHomework: AppContextType['updateHomework'] = async (hw) => asResult(await run(() => api.put(`/homeworks/${hw.id}`, strip(hw)), ['homeworks'], 'Devoir mis à jour.'));
  const deleteHomework: AppContextType['deleteHomework'] = async (id) => asResult(await run(async () => (await api.delete(`/homeworks/${id}`)).data, ['homeworks']), undefined, true);
  const submitHomework: AppContextType['submitHomework'] = async (s) =>
    asResult(await run(() => api.post(`/homeworks/${s.homeworkId}/submit`, { content: s.content, fileName: s.fileName }), ['submissions'], 'Travail déposé.'));
  const gradeSubmission: AppContextType['gradeSubmission'] = async (id, score, feedback) =>
    asResult(await run(() => api.patch(`/submissions/${id}/grade`, { score, feedback }), ['submissions'], 'Note attribuée.'));
  const acknowledgeHomeworkByParent: AppContextType['acknowledgeHomeworkByParent'] = async (id) =>
    asResult(await run(() => api.patch(`/submissions/${id}/acknowledge`), ['submissions'], 'Marqué comme vu.'));
  const publishCorrection: AppContextType['publishCorrection'] = async (id, correctionFileName) =>
    asResult(await run(() => api.patch(`/homeworks/${id}/correction`, { correctionFileName }), ['homeworks'], 'Corrigé publié.'));

  // ---------------- Messagerie & annonces ----------------
  const sendMessage: AppContextType['sendMessage'] = async (m) =>
    asResult(await run(() => api.post('/messages', { ...m, studentId: NIL(m.studentId), isDraft: !!m.isDraft }), ['messages']), undefined, true);
  const deleteDraft: AppContextType['deleteDraft'] = async (id) => asResult(await run(async () => (await api.delete(`/messages/${id}`)).data, ['messages'], 'Brouillon supprimé.'));
  const hideMessageForRecipient: AppContextType['hideMessageForRecipient'] = async (id) => asResult(await run(() => api.patch(`/messages/${id}/hide`), ['messages']));
  const publishAnnouncement: AppContextType['publishAnnouncement'] = async (a) =>
    asResult(await run(() => api.post('/announcements', { title: a.title, content: a.content, targetRole: a.targetRole }), ['announcements'], 'Annonce publiée.'));
  const publishCorrectiveAnnouncement: AppContextType['publishCorrectiveAnnouncement'] = async (id, title, content) =>
    asResult(await run(() => api.post(`/announcements/${id}/correct`, { title, content }), ['announcements'], 'Annonce corrective publiée.'));
  const logConversationAccess = (info: string) => { api.post('/messages/access-log', { info }).catch(() => undefined); };

  const value: AppContextType = {
    currentUser, academicYear, setAcademicYear: changeYear, availableYears, loading, school, reloadAll,
    users, classes, subjects, rooms, students, schedule, grades, absences, feePlan, payments, homeworks, submissions, messages,
    announcements, auditLogs, notifications,
    addStudent, updateStudent, deleteStudent, validatePreRegistration,
    addClass, updateClass, deleteClass, addSubject, updateSubject, deleteSubject, addRoom, updateRoom, deleteRoom,
    addScheduleSlot, updateScheduleSlot, deleteScheduleSlot, addGrade, updateGrade, deleteGrade, calculateStudentAverages,
    addAbsence, justifyAbsence, validateAbsence, deleteAbsence,
    recordPayment, updatePayment, deletePayment, saveFeePlan, getStudentFinancialBalance,
    addHomework, updateHomework, deleteHomework, submitHomework, gradeSubmission, acknowledgeHomeworkByParent, publishCorrection,
    sendMessage, deleteDraft, hideMessageForRecipient, publishAnnouncement, publishCorrectiveAnnouncement, logConversationAccess
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useApp = (): AppContextType => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp doit être utilisé dans <AppProvider>');
  return ctx;
};
