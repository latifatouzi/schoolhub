import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool, withTransaction } from '../config/db.js';
import { env } from '../config/env.js';
import { enrichSchool } from './seed-demo.js';

const dir = dirname(fileURLToPath(import.meta.url));
export const DEMO_PASSWORD = 'Demo#2026';

// Année scolaire de démonstration = année en cours (sept. → août). Les données d'origine (2025-2026)
// sont décalées d'un an pour que le calendrier, les devoirs et les contrôles « à venir » aient du sens aujourd'hui.
const NOW = new Date();
const Y0 = NOW.getMonth() >= 7 ? NOW.getFullYear() : NOW.getFullYear() - 1;
export const DEMO_YEAR = `${Y0}-${Y0 + 1}`;
const SHIFT = Y0 - 2025;
const shiftDate = (v) => v.replace(/^(\d{4})(-\d{2}-\d{2})/, (m, y, rest) => {
  const d = `${y}${rest}`;
  return d >= '2025-08-01' && d < '2026-08-01' ? `${Number(y) + SHIFT}${rest}` : m;
});
const shiftAll = (o) => {
  if (Array.isArray(o)) return o.map(shiftAll);
  if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shiftAll(v)]));
  if (typeof o !== 'string' || !SHIFT) return o;
  return shiftDate(o.replace(/^2025-2026$/, DEMO_YEAR).replace(/^REC-2025-/, `REC-${Y0}-`));
};
const D = shiftAll(JSON.parse(readFileSync(join(dir, 'demo-data.json'), 'utf8')));
const TODAY = NOW.toISOString().slice(0, 10);

const ids = new Map();
const id = (old) => { if (!ids.has(old)) ids.set(old, randomUUID()); return ids.get(old); };
const ref = (old) => (old ? id(old) : null);

async function seedSuperAdmin(db) {
  const hash = await bcrypt.hash(env.superAdmin.password, env.bcryptRounds);
  const r = await db.query(
    `INSERT INTO users (name,email,password_hash,role) VALUES ($1,$2,$3,'SUPER_ADMIN') ON CONFLICT DO NOTHING RETURNING id`,
    [env.superAdmin.name, env.superAdmin.email, hash]);
  console.log(r.rowCount ? `✔ Super Admin créé : ${env.superAdmin.email}` : '• Super Admin déjà présent');
}

async function seedChebbi(db) {
  const exists = await db.query("SELECT 1 FROM schools WHERE lower(email)='direction@ecole-chebbi.tn'");
  if (exists.rowCount) return console.log('• École démo « Abou El Kacem Chebbi » déjà présente');
  const hash = await bcrypt.hash(DEMO_PASSWORD, env.bcryptRounds);
  const sid = randomUUID();
  await db.query(`INSERT INTO schools (id,name,address,email,phone,manager_name,status,approved_at) VALUES ($1,$2,$3,$4,$5,$6,'APPROVED',now())`,
    [sid, 'École Primaire Abou El Kacem Chebbi', 'Avenue de la République, Monastir, Tunisie', 'direction@ecole-chebbi.tn', '+216 73 222 100', 'Dr. Hamdi Hassen']);

  for (const u of D.INITIAL_USERS) {
    await db.query(`INSERT INTO users (id,school_id,name,email,password_hash,role,phone,avatar) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id(u.id), sid, u.name, u.email, hash, u.role, u.phone || null, u.avatar || null]);
  }
  for (const c of D.INITIAL_CLASSES)
    await db.query(`INSERT INTO classes (id,school_id,name,level,section,max_capacity,academic_year,main_teacher_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id(c.id), sid, c.name, c.level, c.section, c.maxCapacity, c.academicYear, ref(c.mainTeacherId)]);
  for (const s of D.INITIAL_SUBJECTS)
    await db.query(`INSERT INTO subjects (id,school_id,name,coefficient,level,color) VALUES ($1,$2,$3,$4,$5,$6)`, [id(s.id), sid, s.name, s.coefficient, s.level, s.color]);
  for (const r of D.INITIAL_ROOMS)
    await db.query(`INSERT INTO rooms (id,school_id,name,capacity,type,is_available) VALUES ($1,$2,$3,$4,$5,$6)`, [id(r.id), sid, r.name, r.capacity, r.type, r.isAvailable]);
  for (const s of D.INITIAL_STUDENTS) {
    await db.query(
      `INSERT INTO students (id,school_id,matricule,first_name,last_name,birth_date,gender,photo_url,academic_year,class_id,parent_name,parent_email,parent_phone,address,medical_notes,registration_date,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [id(s.id), sid, s.matricule, s.firstName, s.lastName, s.birthDate, s.gender, s.photoUrl, s.academicYear, ref(s.classId), s.parentName, s.parentEmail, s.parentPhone, s.address, s.medicalNotes, s.registrationDate, s.status]);
    await db.query(`INSERT INTO enrollments (school_id,student_id,class_id,academic_year,status) VALUES ($1,$2,$3,$4,$5)`, [sid, id(s.id), ref(s.classId), s.academicYear, s.status]);
  }
  for (const u of D.INITIAL_USERS) {
    if (u.linkedStudentId) await db.query('UPDATE users SET linked_student_id=$1 WHERE id=$2', [id(u.linkedStudentId), id(u.id)]);
    for (const s of u.assignedSubjects || []) await db.query('INSERT INTO teacher_subjects (school_id,teacher_id,subject_id) VALUES ($1,$2,$3)', [sid, id(u.id), id(s)]);
    for (const c of u.assignedClasses || []) await db.query('INSERT INTO teacher_classes (school_id,teacher_id,class_id) VALUES ($1,$2,$3)', [sid, id(u.id), id(c)]);
  }
  for (const s of D.INITIAL_SCHEDULE)
    await db.query(`INSERT INTO schedule_slots (id,school_id,academic_year,class_id,subject_id,teacher_id,room_id,day_of_week,start_time,end_time) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id(s.id), sid, s.academicYear, id(s.classId), id(s.subjectId), id(s.teacherId), id(s.roomId), s.dayOfWeek, s.startTime, s.endTime]);
  for (const g of D.INITIAL_GRADES)
    await db.query(`INSERT INTO grades (id,school_id,student_id,subject_id,class_id,term,academic_year,exam_type,score,coefficient,grade_date,comment) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id(g.id), sid, id(g.studentId), id(g.subjectId), ref(g.classId), g.term, g.academicYear, g.examType, g.score, g.coefficient, g.date, g.comment || null]);
  for (const a of D.INITIAL_ABSENCES)
    await db.query(`INSERT INTO absences (id,school_id,student_id,absence_date,duration_hours,academic_year,is_justified,justification_reason,justified_by_parent_date,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id(a.id), sid, id(a.studentId), a.date, a.durationHours, a.academicYear, a.isJustified, a.justificationReason || null, a.justifiedByParentDate || null, a.status]);
  const f = D.INITIAL_FEE_PLAN;
  await db.query(`INSERT INTO fee_plans (school_id,academic_year,registration_fee,term1_fee,term2_fee,term3_fee) VALUES ($1,$2,$3,$4,$5,$6)`, [sid, f.academicYear, f.registrationFee, f.term1Fee, f.term2Fee, f.term3Fee]);
  for (const p of D.INITIAL_PAYMENTS)
    await db.query(`INSERT INTO payments (id,school_id,receipt_number,student_id,academic_year,amount,payment_date,payment_method,tranche,status,notes,pdf_generated) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id(p.id), sid, p.receiptNumber, id(p.studentId), p.academicYear, p.amount, p.paymentDate, p.paymentMethod, p.tranche, p.status, p.notes || null, p.pdfGenerated]);
  for (const h of D.INITIAL_HOMEWORK)
    await db.query(`INSERT INTO homeworks (id,school_id,title,description,subject_id,class_id,teacher_id,due_date,academic_year,attachments,correction_file,correction_published,max_score) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [id(h.id), sid, h.title, h.description, id(h.subjectId), id(h.classId), id(h.teacherId), h.dueDate, h.academicYear, h.attachments || [], h.correctionFile || null, h.correctionPublished, h.maxScore]);
  for (const s of D.INITIAL_SUBMISSIONS)
    await db.query(`INSERT INTO homework_submissions (id,school_id,homework_id,student_id,submitted_at,content,file_name,score,teacher_feedback,graded_at,is_late,parent_acknowledged,parent_acknowledged_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [id(s.id), sid, id(s.homeworkId), id(s.studentId), s.submittedAt, s.content, s.fileName || null, s.score ?? null, s.teacherFeedback || null, s.gradedAt || null, s.isLate, s.parentAcknowledged, s.parentAcknowledgedAt || null]);
  for (const m of D.INITIAL_MESSAGES)
    await db.query(`INSERT INTO messages (id,school_id,sender_id,sender_name,sender_role,recipient_id,recipient_name,recipient_role,student_id,subject,body,sent_at,is_draft,hidden_by_recipient,download_url,attachments) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [id(m.id), sid, id(m.senderId), m.senderName, m.senderRole, id(m.recipientId), m.recipientName, m.recipientRole, ref(m.studentId), m.subject, m.body, m.sentAt || null, m.isDraft, !!m.hiddenByRecipient, m.downloadUrl || null, m.attachments || []]);
  for (const a of D.INITIAL_ANNOUNCEMENTS)
    await db.query(`INSERT INTO announcements (id,school_id,title,content,target_role,published_at,author_name,is_corrective) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id(a.id), sid, a.title, a.content, a.targetRole, a.publishedAt, a.authorName, !!a.isCorrective]);
  for (const l of D.INITIAL_AUDIT_LOGS)
    await db.query(`INSERT INTO audit_logs (school_id,user_id,user_name,user_role,action,entity,entity_id,details,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [sid, ref(l.userId), l.userName, l.userRole, l.action, l.entity, l.entityId, l.details, l.timestamp]);
  for (const n of D.INITIAL_NOTIFICATIONS)
    await db.query(`INSERT INTO notification_logs (school_id,created_at,recipient_name,recipient_contact,type,channel,status,summary) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [sid, n.date, n.recipientName, n.recipientContact, n.type, n.channel, n.status, n.summary]);

  // compteurs atomiques : repartent après les numéros existants
  const maxMat = Math.max(0, ...D.INITIAL_STUDENTS.filter((s) => s.matricule.startsWith('MAT-')).map((s) => Number(s.matricule.split('-')[2])));
  const maxRec = Math.max(100, ...D.INITIAL_PAYMENTS.map((p) => Number(p.receiptNumber.split('-')[2])));
  await db.query(`INSERT INTO counters (school_id,key,value) VALUES ($1,'matricule:2025',$2),($1,$3,$4)`, [sid, maxMat, `receipt:${Y0}`, maxRec - 100]);
  // Directeur (rôle ajouté en v3) : pilotage pédagogique et tableaux de bord, sans gestion des comptes
  await db.query(`INSERT INTO users (school_id,name,email,password_hash,role,phone) VALUES ($1,'Mme Rim Bouaziz','directeur@ecole-chebbi.tn',$2,'DIRECTOR','+216 73 222 101')`, [sid, hash]);
  const r = await enrichSchool(db, sid, { seed: 42, year: DEMO_YEAR, today: TODAY, hash, domain: 'ecole-chebbi.tn', departures: 7,
    cities: ['Sousse', 'Sousse', 'Hammam Sousse', 'Sahloul', 'Msaken', 'Akouda', 'Kalâa Kebira'],
    targets: { 'CP - Section A': 20, 'CE1 - Section A': 18, 'CE2 - Section A': 22, 'CM1 - Section A': 27, 'CM2 - Section A': 23 } });
  console.log('✔ École démo « Abou El Kacem Chebbi » créée (données d’origine + données de démonstration :', JSON.stringify(r), ')');
}

/** 2e école approuvée, complète (6 rôles) : sert aussi à vérifier l'isolation (elle ne voit jamais les données de l'école 1). */
async function seedIbnKhaldoun(db) {
  const exists = await db.query("SELECT 1 FROM schools WHERE lower(email)='direction@ibn-khaldoun.tn'");
  if (exists.rowCount) return console.log('• École démo « Ibn Khaldoun » déjà présente');
  const hash = await bcrypt.hash(DEMO_PASSWORD, env.bcryptRounds);
  const sid = randomUUID();
  await db.query(`INSERT INTO schools (id,name,address,email,phone,manager_name,status,approved_at) VALUES ($1,'École Ibn Khaldoun','12 rue des Jasmins, Sousse','direction@ibn-khaldoun.tn','+216 73 400 200','Mme Nadia Kefi','APPROVED',now())`, [sid]);
  const teacher = randomUUID();
  await db.query(`INSERT INTO users (school_id,name,email,password_hash,role,phone) VALUES
      ($1,'Mme Nadia Kefi','direction@ibn-khaldoun.tn',$2,'ADMIN','+216 73 400 200'),
      ($1,'M. Hatem Ben Amor','directeur@ibn-khaldoun.tn',$2,'DIRECTOR','+216 73 400 201'),
      ($1,'Mme Olfa Mrad','compta@ibn-khaldoun.tn',$2,'ACCOUNTANT','+216 73 400 205')`, [sid, hash]);
  await db.query(`INSERT INTO users (id,school_id,name,email,password_hash,role,phone) VALUES ($1,$2,'M. Sami Jlassi','sami.jlassi@ibn-khaldoun.tn',$3,'TEACHER','+216 98 400 210')`, [teacher, sid, hash]);
  const subjects = [['Langue Arabe', 3, '#0284c7'], ['Langue Française', 3, '#4f46e5'], ['Mathématiques', 3, '#0d9488'], ['Éveil Scientifique', 2, '#16a34a'],
    ['Histoire & Géographie', 1.5, '#d97706'], ['Éducation Civique & Islamique', 1.5, '#9333ea'], ['Arts Plastiques & Musique', 1, '#db2777'], ['Éducation Physique', 1, '#e11d48']];
  const subj = {};
  for (const [name, coef, color] of subjects) subj[name] = (await db.query('INSERT INTO subjects (school_id,name,coefficient,color) VALUES ($1,$2,$3,$4) RETURNING id', [sid, name, coef, color])).rows[0].id;
  for (const [name, type, cap] of [['Salle A1', 'Classe', 28], ['Salle A2', 'Classe', 28], ['Salle B1', 'Classe', 30], ['Salle B2', 'Classe', 30], ['Salle B3', 'Classe', 30], ['Salle multimédia', 'Informatique', 24]])
    await db.query('INSERT INTO rooms (school_id,name,type,capacity) VALUES ($1,$2,$3,$4)', [sid, name, type, cap]);
  const cls = {};
  for (const [lvl, cap] of [['CP', 24], ['CE1', 24], ['CE2', 24], ['CM1', 26], ['CM2', 26]])
    cls[lvl] = (await db.query(`INSERT INTO classes (school_id,name,level,section,max_capacity,academic_year,main_teacher_id) VALUES ($1,$2,$3,'A',$4,$5,$6) RETURNING id`,
      [sid, `${lvl} - Section A`, lvl, cap, DEMO_YEAR, lvl === 'CE2' ? teacher : null])).rows[0].id;
  await db.query('INSERT INTO teacher_classes (school_id,teacher_id,class_id) VALUES ($1,$2,$3),($1,$2,$4)', [sid, teacher, cls.CE2, cls.CM1]);
  await db.query('INSERT INTO teacher_subjects (school_id,teacher_id,subject_id) VALUES ($1,$2,$3),($1,$2,$4)', [sid, teacher, subj['Mathématiques'], subj['Éveil Scientifique']]);
  await db.query('INSERT INTO fee_plans (school_id,academic_year,registration_fee,term1_fee,term2_fee,term3_fee) VALUES ($1,$2,200,450,450,450)', [sid, DEMO_YEAR]);
  const stu = randomUUID();
  await db.query(`INSERT INTO students (id,school_id,matricule,first_name,last_name,birth_date,gender,academic_year,class_id,parent_name,parent_email,parent_phone,address,status)
                  VALUES ($1,$2,'MAT-2025-001','Yassine','Khelifi','2016-05-02','M',$3,$4,'M. Mourad Khelifi','mourad.khelifi@gmail.com','+216 22 410 410','5 rue Ibn Sina, Sousse','ACTIF')`, [stu, sid, DEMO_YEAR, cls.CE2]);
  await db.query(`INSERT INTO users (school_id,name,email,password_hash,role,linked_student_id) VALUES
      ($1,'M. Mourad Khelifi','mourad.khelifi@gmail.com',$2,'PARENT',$3),
      ($1,'Yassine Khelifi','yassine.khelifi@eleve-ibnkhaldoun.tn',$2,'STUDENT',$3)`, [sid, hash, stu]);
  await db.query(`INSERT INTO counters (school_id,key,value) VALUES ($1,'matricule:2025',1)`, [sid]);
  // Quelques notes et une absence pour l'élève de démonstration
  for (const [name, a, b] of [['Mathématiques', 15, 16.5], ['Langue Arabe', 13, 14], ['Langue Française', 12.5, 11], ['Éveil Scientifique', 14, 15]]) {
    await db.query(`INSERT INTO grades (school_id,student_id,subject_id,class_id,term,academic_year,exam_type,score,coefficient,grade_date) VALUES
        ($1,$2,$3,$4,'Trimestre 1',$5,'Contrôle Continu',$6,1,$7),($1,$2,$3,$4,'Trimestre 1',$5,'Contrôle Continu',$8,1,$9)`,
      [sid, stu, subj[name], cls.CE2, DEMO_YEAR, a, `${Y0}-10-15`, b, `${Y0}-11-12`]);
  }
  await db.query(`INSERT INTO absences (school_id,student_id,absence_date,duration_hours,academic_year,status) VALUES ($1,$2,$3,2,$4,'NON_JUSTIFIEE')`, [sid, stu, `${Y0}-11-10`, DEMO_YEAR]);
  await db.query(`INSERT INTO enrollments (school_id,student_id,class_id,academic_year,status) VALUES ($1,$2,$3,$4,'ACTIF')`, [sid, stu, cls.CE2, DEMO_YEAR]);
  const r = await enrichSchool(db, sid, { seed: 7, year: DEMO_YEAR, today: TODAY, hash, domain: 'ibn-khaldoun.tn', departures: 5,
    cities: ['Sousse', 'Sousse', 'Khezama', 'Hammam Sousse', 'Zaouiet Sousse', 'Kalâa Seghira'],
    targets: { 'CP - Section A': 21, 'CE1 - Section A': 20, 'CE2 - Section A': 23, 'CM1 - Section A': 19, 'CM2 - Section A': 18 } });
  console.log('✔ École démo « Ibn Khaldoun » créée (6 rôles + données de démonstration :', JSON.stringify(r), ')');
}

async function seedPending(db) {
  const exists = await db.query("SELECT 1 FROM schools WHERE lower(email)='contact@oliviers.tn'");
  if (exists.rowCount) return console.log('• École en attente déjà présente');
  const hash = await bcrypt.hash(DEMO_PASSWORD, env.bcryptRounds);
  const sid = randomUUID();
  await db.query(`INSERT INTO schools (id,name,address,email,phone,manager_name,status) VALUES ($1,'Collège Les Oliviers','5 avenue Habib Bourguiba, Sfax','contact@oliviers.tn','+216 74 300 300','M. Anis Trabelsi','PENDING')`, [sid]);
  await db.query(`INSERT INTO users (school_id,name,email,password_hash,role,phone) VALUES ($1,'M. Anis Trabelsi','contact@oliviers.tn',$2,'ADMIN','+216 74 300 300')`, [sid, hash]);
  console.log('✔ École « Les Oliviers » créée en statut PENDING (à approuver depuis le Super Admin)');
}

try {
  await withTransaction(async (db) => {
    await seedSuperAdmin(db);
    await seedChebbi(db);
    await seedIbnKhaldoun(db);
    await seedPending(db);
  });
  console.log('\nTerminé. Mot de passe des comptes de démonstration :', DEMO_PASSWORD);
} catch (err) {
  console.error('✘ Seed impossible :', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
