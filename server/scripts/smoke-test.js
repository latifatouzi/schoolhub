/**
 * Test d'intégration de bout en bout — à lancer API démarrée et base seedée :
 *   npm run db:reset   (réinitialise les données de démo)
 *   npm run dev        (autre terminal)
 *   npm run test:smoke
 * Variable optionnelle : API_URL (défaut http://localhost:5000/api)
 */
const API = process.env.API_URL || 'http://localhost:5000/api';
const PWD = 'Demo#2026';
const SUPER = { email: process.env.SUPER_ADMIN_EMAIL || 'superadmin@platform.tn', password: process.env.SUPER_ADMIN_PASSWORD || 'SuperAdmin#2026' };

let passed = 0, failed = 0;
const results = [];
function check(name, cond, extra = '') {
  (cond ? passed++ : failed++);
  results.push(`${cond ? '  ✔' : '  ✘'} ${name}${cond ? '' : '  ' + extra}`);
}
async function call(method, path, { token, body } = {}) {
  const res = await fetch(API + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null; try { data = await res.json(); } catch { /* vide */ }
  return { status: res.status, data };
}
const login = async (email, password = PWD) => {
  const r = await call('POST', '/auth/login', { body: { email, password } });
  return { ...r, token: r.data?.accessToken, user: r.data?.user };
};
const section = (t) => results.push(`\n${t}`);
const NOW = new Date();
const Y0 = NOW.getMonth() >= 7 ? NOW.getFullYear() : NOW.getFullYear() - 1;
const YEAR = `${Y0}-${Y0 + 1}`;

async function main() {
  section('1. Santé & authentification');
  check('GET /health répond 200', (await call('GET', '/health')).status === 200);
  check('Route protégée sans jeton → 401', (await call('GET', '/students')).status === 401);
  check('Mauvais mot de passe → 401', (await login('direction@ecole-chebbi.tn', 'Mauvais#123')).status === 401);

  const sa = await login(SUPER.email, SUPER.password);
  check('Connexion Super Admin', sa.status === 200 && sa.user?.role === 'SUPER_ADMIN', JSON.stringify(sa.data));

  section('2. Inscription d’une école → Pending → approbation');
  const stamp = Date.now();
  const email = `ecole.${stamp}@test.tn`;
  const reg = await call('POST', '/auth/register-school', { body: { schoolName: `École Test ${stamp}`, address: '1 rue du Test', email, phone: '+21670000000', managerName: 'Test Manager', password: 'Test#2026ab', confirmPassword: 'Test#2026ab' } });
  check('Inscription école → 201', reg.status === 201, JSON.stringify(reg.data));
  check('Inscription avec mots de passe différents → 400', (await call('POST', '/auth/register-school', { body: { schoolName: 'X', address: 'Y', email: 'a@b.tn', phone: '123456', managerName: 'Z', password: 'Test#2026ab', confirmPassword: 'autre' } })).status === 400);
  check('Email déjà utilisé → 409', (await call('POST', '/auth/register-school', { body: { schoolName: 'Dup', address: 'Y', email, phone: '+21670000000', managerName: 'Z', password: 'Test#2026ab', confirmPassword: 'Test#2026ab' } })).status === 409);
  const pend = await login(email, 'Test#2026ab');
  check('Connexion refusée tant que PENDING (403)', pend.status === 403 && pend.data?.details?.code === 'SCHOOL_PENDING', JSON.stringify(pend.data));
  const schools = await call('GET', '/superadmin/schools?status=PENDING', { token: sa.token });
  const mine = schools.data?.find((s) => s.email === email);
  check('Le Super Admin voit la demande PENDING', !!mine);
  check('Un School Admin ne peut pas accéder au Super Admin (403)', (await call('GET', '/superadmin/stats', { token: (await login('direction@ecole-chebbi.tn')).token })).status === 403);
  const appr = await call('PATCH', `/superadmin/schools/${mine.id}/approve`, { token: sa.token });
  check('Approbation → APPROVED', appr.data?.status === 'APPROVED', JSON.stringify(appr.data));
  const okLogin = await login(email, 'Test#2026ab');
  check('Connexion possible après approbation', okLogin.status === 200 && okLogin.user?.role === 'ADMIN');
  const susp = await call('PATCH', `/superadmin/schools/${mine.id}/suspend`, { token: sa.token });
  check('Suspension de l’école', susp.data?.status === 'SUSPENDED');
  check('Jeton existant refusé après suspension (403)', (await call('GET', '/classes', { token: okLogin.token })).status === 403);
  check('Connexion refusée après suspension (403)', (await login(email, 'Test#2026ab')).status === 403);
  await call('PATCH', `/superadmin/schools/${mine.id}/activate`, { token: sa.token });
  check('Réactivation → connexion à nouveau possible', (await login(email, 'Test#2026ab')).status === 200);

  section('3. Isolation entre écoles (multi-tenant)');
  const A = await login('direction@ecole-chebbi.tn');
  const B = await login('direction@ibn-khaldoun.tn');
  check('Connexion admin école A et école B', A.status === 200 && B.status === 200);
  const stA = (await call('GET', '/students', { token: A.token })).data || [];
  const stB = (await call('GET', '/students', { token: B.token })).data || [];
  check('École A voit ses élèves', stA.length >= 5, `n=${stA.length}`);
  check('École B ne voit que les siens', stB.length >= 1 && stB.every((s) => !stA.some((a) => a.id === s.id)), `n=${stB.length}`);
  const clsA = (await call('GET', '/classes', { token: A.token })).data || [];
  const clsB = (await call('GET', '/classes', { token: B.token })).data || [];
  check('Classes isolées', clsB.every((c) => !clsA.some((a) => a.id === c.id)));
  check('B ne peut pas modifier un élève de A (404)', (await call('PUT', `/students/${stA[0].id}`, { token: B.token, body: { firstName: 'Piraté' } })).status === 404);
  check('B ne peut pas supprimer une classe de A (404)', (await call('DELETE', `/classes/${clsA[0].id}`, { token: B.token })).status === 404);
  check('B ne peut pas inscrire un élève dans une classe de A (400)', (await call('POST', '/students', { token: B.token, body: { firstName: 'X', lastName: 'Y', gender: 'M', academicYear: YEAR, classId: clsA[0].id, status: 'ACTIF' } })).status === 400);
  const forged = await call('POST', '/subjects', { token: B.token, body: { name: `Matière forgée ${stamp}`, coefficient: 1, schoolId: A.user.schoolId } });
  const subjA = (await call('GET', '/subjects', { token: A.token })).data || [];
  check('school_id envoyé par le client est ignoré (matière créée chez B, pas chez A)', forged.status === 201 && !subjA.some((s) => s.id === forged.data?.id));
  check('Annuaire/utilisateurs : B ne liste pas les comptes de A', (await call('GET', '/users', { token: B.token })).data?.every((u) => u.schoolId === B.user.schoolId));
  check('Journal d’audit isolé', (await call('GET', '/audit', { token: B.token })).data?.every((l) => !String(l.details).includes('Rayan')));

  section('4. Rôles et permissions (école A)');
  const teacher = await login('youssef.mansour@ecole-chebbi.tn');
  const parent = await login('samira.bensalem@gmail.com');
  const student = await login('rayan.bensalem@eleve-chebbi.tn');
  const acc = await login('compta@ecole-chebbi.tn');
  check('Connexions enseignant / parent / élève / comptable', [teacher, parent, student, acc].every((x) => x.status === 200));
  check('Enseignant ne peut pas créer de classe (403)', (await call('POST', '/classes', { token: teacher.token, body: { name: 'X', level: 'CP', maxCapacity: 20, academicYear: YEAR } })).status === 403);
  check('Parent ne peut pas créer d’élève (403)', (await call('POST', '/students', { token: parent.token, body: {} })).status === 403);
  const pStud = (await call('GET', '/students', { token: parent.token })).data || [];
  check('Parent ne voit que son enfant', pStud.length === 1 && pStud[0].id === parent.user.linkedStudentId);
  check('Élève ne voit que lui-même', ((await call('GET', '/students', { token: student.token })).data || []).length === 1);
  check('Élève ne voit aucun paiement', ((await call('GET', '/payments', { token: student.token })).data || []).length === 0);
  const tGrades = (await call('GET', '/grades', { token: teacher.token })).data || [];
  check('Enseignant voit les notes de ses classes uniquement', tGrades.length > 0 && tGrades.every((g) => stA.some((s) => s.id === g.studentId)));
  check('Comptable n’accède pas aux notes', ((await call('GET', '/grades', { token: acc.token })).data || []).length === 0);
  check('Parent ne peut pas écrire à un élève (RBAC 403)', (await call('POST', '/messages', { token: parent.token, body: { recipientId: student.user.id, subject: 'x', body: 'y' } })).status === 403);
  check('Enseignant ne peut pas lire l’audit (403)', (await call('GET', '/audit', { token: teacher.token })).status === 403);

  section('5. Règles métier');
  const cmA = clsA.find((c) => c.name.includes('CM2'));
  const slots = (await call('GET', '/schedule', { token: A.token })).data || [];
  const s0 = slots[0];
  const conflict = await call('POST', '/schedule', { token: A.token, body: { academicYear: s0.academicYear, classId: s0.classId, subjectId: s0.subjectId, teacherId: s0.teacherId, roomId: s0.roomId, dayOfWeek: s0.dayOfWeek, startTime: s0.startTime, endTime: s0.endTime } });
  check('Conflit emploi du temps détecté (409)', conflict.status === 409, JSON.stringify(conflict.data));
  check('Suppression d’une classe avec élèves actifs refusée (409)', (await call('DELETE', `/classes/${cmA.id}`, { token: A.token })).status === 409);
  const before = (await call('GET', '/payments', { token: A.token })).data || [];
  const pay = await call('POST', '/payments', { token: acc.token, body: { studentId: parent.user.linkedStudentId, academicYear: YEAR, amount: 100, paymentMethod: 'Espèces', tranche: 'Trimestre 2' } });
  check('Paiement enregistré avec numéro de reçu unique', pay.status === 201 && new RegExp(`^REC-${Y0}-\\d{5}$`).test(pay.data?.receiptNumber) && !before.some((p) => p.receiptNumber === pay.data.receiptNumber), JSON.stringify(pay.data));
  const pMsgs = (await call('GET', '/messages', { token: parent.token })).data || [];
  check('Le parent reçoit automatiquement la confirmation de paiement', pMsgs.some((m) => m.subject.includes(pay.data?.receiptNumber)));
  const nm = await call('POST', '/students', { token: A.token, body: { firstName: 'Test', lastName: `Élève${stamp}`, gender: 'F', academicYear: YEAR, classId: cmA.id, status: 'ACTIF' } });
  check('Création d’élève avec matricule généré', nm.status === 201 && new RegExp(`^MAT-${Y0}-\\d{3}$`).test(nm.data?.matricule), JSON.stringify(nm.data));
  const del = await call('DELETE', `/students/${nm.data?.id}`, { token: A.token });
  const after = ((await call('GET', '/students', { token: A.token })).data || []).find((s) => s.id === nm.data?.id);
  check('Suppression logique (radiation) conservant l’historique', del.status === 200 && after?.status === 'RADIE');
  const badGrade = await call('POST', '/grades', { token: teacher.token, body: { studentId: stA[0].id, subjectId: subjA[0]?.id, term: 'Trimestre 1', academicYear: YEAR, examType: 'Contrôle Continu', score: 25, coefficient: 1 } });
  check('Note > 20 refusée (400)', badGrade.status === 400);
  const refreshed = await call('POST', '/auth/refresh', { body: { refreshToken: A.data?.refreshToken || (await call('POST', '/auth/login', { body: { email: 'direction@ecole-chebbi.tn', password: PWD } })).data.refreshToken } });
  check('Rotation du refresh token', refreshed.status === 200 && !!refreshed.data?.accessToken);


  section('6. Rôle Directeur');
  const dir = await login('directeur@ecole-chebbi.tn');
  check('Connexion du directeur', dir.status === 200 && dir.user?.role === 'DIRECTOR', JSON.stringify(dir.data));
  check('Directeur voit tous les élèves de son école', ((await call('GET', '/students', { token: dir.token })).data || []).length === ((await call('GET', '/students', { token: A.token })).data || []).length);
  check('Directeur ne peut pas créer de compte (403)', (await call('POST', '/users', { token: dir.token, body: { name: 'X Y', email: `x${stamp}@t.tn`, password: 'Test#2026ab', role: 'TEACHER' } })).status === 403);
  check('Directeur ne peut pas modifier les paramètres de l’école (403)', (await call('PUT', '/school', { token: dir.token, body: { name: 'Pirate' } })).status === 403);
  check('Directeur ne peut pas encaisser un paiement (403)', (await call('POST', '/payments', { token: dir.token, body: { studentId: stA[0].id, academicYear: YEAR, amount: 10, paymentMethod: 'Espèces', tranche: 'Autre' } })).status === 403);
  const annD = await call('POST', '/announcements', { token: dir.token, body: { title: 'Annonce directeur', content: 'Test', targetRole: 'ALL' } });
  check('Directeur publie une annonce', annD.status === 201);
  const adminUsers = (await call('GET', '/users', { token: A.token })).data || [];
  check('L’admin peut créer un compte Directeur', (await call('POST', '/users', { token: A.token, body: { name: 'Dir Test', email: `dir${stamp}@test.tn`, password: 'Test#2026ab', role: 'DIRECTOR' } })).status === 201 && adminUsers.length > 0);

  section('7. Contrôles, devoirs surveillés, examens (dates)');
  const hwNoDesc = await call('POST', '/homeworks', { token: A.token, body: { title: 'Devoir sans consigne', subjectId: subjA[0].id, classId: cmA.id, dueDate: `${Y0}-12-20`, academicYear: YEAR } });
  check('Devoir sans description accepté (bug corrigé)', hwNoDesc.status === 201, JSON.stringify(hwNoDesc.data));
  const subjAll = (await call('GET', '/subjects', { token: A.token })).data || [];
  const tSlots = (await call('GET', '/schedule', { token: teacher.token })).data || [];
  const tClass = tSlots[0]?.classId;
  const evBody = { title: `Contrôle test ${stamp}`, evalType: 'CONTROLE', classId: tClass, subjectId: subjAll[0].id, date: `${Y0 + 1}-01-20`, startTime: '08:00', durationMinutes: 60, term: 'Trimestre 2', academicYear: YEAR };
  const ev = await call('POST', '/evaluations', { token: teacher.token, body: evBody });
  check('Enseignant programme un contrôle dans sa classe', ev.status === 201, JSON.stringify(ev.data));
  const clash = await call('POST', '/evaluations', { token: A.token, body: { ...evBody, title: 'Autre', evalType: 'DEVOIR_SURVEILLE', startTime: '08:30' } });
  check('Deux évaluations au même moment pour la même classe → 409', clash.status === 409, JSON.stringify(clash.data));
  const otherClass = clsA.find((c) => !(teacher.user.assignedClasses || []).includes(c.id) && !tSlots.some((s) => s.classId === c.id));
  if (otherClass) check('Enseignant ne peut pas programmer dans une classe qui n’est pas la sienne (403)', (await call('POST', '/evaluations', { token: teacher.token, body: { ...evBody, classId: otherClass.id } })).status === 403);
  check('Élève ne peut pas programmer d’évaluation (403)', (await call('POST', '/evaluations', { token: student.token, body: evBody })).status === 403);
  check('Date invalide refusée (400)', (await call('POST', '/evaluations', { token: A.token, body: { ...evBody, date: '20-01-2027' } })).status === 400);
  const upd = await call('PUT', `/evaluations/${ev.data?.id}`, { token: teacher.token, body: { date: `${Y0 + 1}-01-22` } });
  check('Modification de la date d’une évaluation', upd.status === 200 && upd.data?.date === `${Y0 + 1}-01-22`, JSON.stringify(upd.data));
  check('École B ne voit pas l’évaluation de A', !((await call('GET', '/evaluations', { token: B.token })).data || []).some((e) => e.id === ev.data?.id));
  check('École B ne peut pas modifier l’évaluation de A (404)', (await call('PUT', `/evaluations/${ev.data?.id}`, { token: B.token, body: { title: 'Piraté' } })).status === 404);
  const sEv = (await call('GET', '/evaluations', { token: student.token })).data || [];
  const myClass = pStud[0]?.classId;
  check('Élève ne voit que les évaluations de sa classe', sEv.length > 0 && sEv.every((e) => e.classId === myClass));
  check('Suppression d’une évaluation', (await call('DELETE', `/evaluations/${ev.data?.id}`, { token: teacher.token })).status === 200);

  section('8. Calendrier scolaire');
  const evt = await call('POST', '/events', { token: dir.token, body: { title: `Réunion test ${stamp}`, eventType: 'REUNION', startDate: `${Y0}-12-06`, academicYear: YEAR } });
  check('Directeur ajoute un événement (fin = début par défaut)', evt.status === 201 && evt.data?.endDate === `${Y0}-12-06`, JSON.stringify(evt.data));
  check('Date de fin avant le début → 400', (await call('POST', '/events', { token: A.token, body: { title: 'X', eventType: 'SORTIE', startDate: `${Y0}-12-10`, endDate: `${Y0}-12-01`, academicYear: YEAR } })).status === 400);
  check('Parent ne peut pas créer d’événement (403)', (await call('POST', '/events', { token: parent.token, body: { title: 'X', eventType: 'SORTIE', startDate: `${Y0}-12-10`, academicYear: YEAR } })).status === 403);
  const calP = (await call('GET', `/calendar?from=${Y0}-09-01&to=${Y0 + 1}-08-31`, { token: parent.token })).data || [];
  check('Calendrier du parent : devoirs + évaluations + événements', ['DEVOIR', 'EVALUATION', 'EVENEMENT'].every((src) => calP.some((i) => i.source === src)), JSON.stringify(calP.slice(0, 2)));
  check('Calendrier du parent limité à la classe de son enfant', calP.filter((i) => i.source !== 'EVENEMENT').every((i) => i.classId === myClass));
  const calB = (await call('GET', `/calendar?from=${Y0}-09-01&to=${Y0 + 1}-08-31`, { token: B.token })).data || [];
  check('Calendrier de B sans aucun élément de A', !calB.some((i) => i.id === evt.data?.id) && !calB.some((i) => clsA.some((c) => c.id === i.classId)));
  check('Parent ne peut pas filtrer sur une autre classe', ((await call('GET', `/calendar?classId=${clsA.find((c) => c.id !== myClass).id}`, { token: parent.token })).data || []).length === 0);
  check('Suppression de l’événement', (await call('DELETE', `/events/${evt.data?.id}`, { token: dir.token })).status === 200);

  section('9. Tableaux de bord BI');
  const names = ['general', 'finance', 'pedagogy', 'absences', 'teachers', 'enrollments', 'communication', 'resources', 'risks', 'strategy'];
  for (const n of names) {
    const r = await call('GET', `/bi/${n}?academicYear=${YEAR}`, { token: dir.token });
    check(`BI « ${n} » répond 200`, r.status === 200 && r.data?.year === YEAR, JSON.stringify(r.data).slice(0, 200));
  }
  const gA = (await call('GET', '/bi/general', { token: A.token })).data;
  const gB = (await call('GET', '/bi/general', { token: B.token })).data;
  check('BI : le total d’élèves compte uniquement l’école', gA.totals.students === stA.filter((s) => s.status === 'ACTIF').length && gB.totals.students === stB.filter((s) => s.status === 'ACTIF').length);
  check('Comptable : tableau financier autorisé', (await call('GET', '/bi/finance', { token: acc.token })).status === 200);
  check('Comptable : autres tableaux refusés (403)', (await call('GET', '/bi/pedagogy', { token: acc.token })).status === 403);
  check('Enseignant / parent : BI refusée (403)', (await call('GET', '/bi/general', { token: teacher.token })).status === 403 && (await call('GET', '/bi/general', { token: parent.token })).status === 403);
  check('Tableau inconnu → 404', (await call('GET', '/bi/inconnu', { token: dir.token })).status === 404);

  section('10. Accusé de lecture & filtre par année');
  const inbox = ((await call('GET', '/messages', { token: parent.token })).data || []).filter((m) => m.recipientId === parent.user.id);
  check('Le parent marque un message comme lu', (await call('PATCH', `/messages/${inbox[0]?.id}/read`, { token: parent.token })).status === 200);
  check('Un autre utilisateur ne peut pas marquer ce message (404)', (await call('PATCH', `/messages/${inbox[0]?.id}/read`, { token: teacher.token })).status === 404);
  const pYear = (await call('GET', `/payments?academicYear=${YEAR}`, { token: A.token })).data || [];
  const pAll = (await call('GET', '/payments', { token: A.token })).data || [];
  check('Paiements filtrés par année scolaire', pYear.length > 0 && pYear.length < pAll.length && pYear.every((p) => p.academicYear === YEAR));
  check('Notes filtrées par année scolaire', ((await call('GET', `/grades?academicYear=${YEAR}`, { token: A.token })).data || []).every((g) => g.academicYear === YEAR));

  console.log(results.join('\n'));
  console.log(`\nRésultat : ${passed} réussis, ${failed} échoués`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error('Erreur du test :', e.message, '\nL’API est-elle démarrée sur', API, '?'); process.exit(2); });
