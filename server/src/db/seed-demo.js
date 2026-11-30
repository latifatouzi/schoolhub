// Génération de données de démonstration réalistes (fictives) pour une école :
// effectifs complets, emploi du temps sans conflit, notes, absences, paiements, historique sur 3 années,
// contrôles programmés, calendrier, devoirs et échanges parents — afin que les tableaux de bord BI aient du sens.
// Aucune donnée personnelle réelle : noms tirés au hasard (générateur déterministe).
import { randomUUID } from 'node:crypto';

const BOYS = ['Ahmed', 'Mohamed', 'Youssef', 'Amine', 'Omar', 'Aziz', 'Hamza', 'Iyed', 'Rayen', 'Skander', 'Elyes', 'Mehdi', 'Ayoub', 'Firas', 'Wassim', 'Karim', 'Zied', 'Anas', 'Taha', 'Ali', 'Selim', 'Ghaith', 'Fares', 'Nidhal', 'Aymen'];
const GIRLS = ['Amira', 'Yasmine', 'Eya', 'Mariem', 'Salma', 'Rania', 'Farah', 'Lina', 'Sarra', 'Ines', 'Chaima', 'Rahma', 'Aya', 'Asma', 'Hiba', 'Nada', 'Emna', 'Syrine', 'Rim', 'Ons', 'Wiem', 'Dorra', 'Amal', 'Lilia', 'Malak'];
const LAST = ['Ben Ali', 'Trabelsi', 'Gharbi', 'Hammami', 'Bouazizi', 'Ayari', 'Dridi', 'Sassi', 'Khelifa', 'Jebali', 'Ferchichi', 'Mansouri', 'Haddad', 'Zouari', 'Karray', 'Masmoudi', 'Abid', 'Jlassi', 'Ouni', 'Riahi', 'Baccouche', 'Belhaj', 'Toumi', 'Guesmi', 'Nasri', 'Rekik', 'Fourati', 'Kallel', 'Sfar', 'Chaabane', 'Mabrouk', 'Romdhane', 'Bouslama', 'Hajji', 'Zaier'];
export const LEVELS = ['CP', 'CE1', 'CE2', 'CM1', 'CM2'];

export function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const weekday = (d) => { let x = d; while (new Date(`${x}T12:00:00Z`).getUTCDay() === 0) x = addDays(x, 1); return x; };
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const ascii = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');

export async function insertMany(db, table, cols, rows) {
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const params = [];
    const values = chunk.map((r) => `(${r.map((v) => { params.push(v); return '$' + params.length; }).join(',')})`).join(',');
    await db.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES ${values}`, params);
  }
}

/**
 * Complète l'école `sid` pour l'année `year` (ex. 2026-2027).
 * opts : { seed, domain, cities, targets: { [classId]: effectif visé }, hash, today, extraTeachers }
 */
export async function enrichSchool(db, sid, opts) {
  const R = rng(opts.seed);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const normal = () => { let u = 0, v = 0; while (!u) u = R(); while (!v) v = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const YEAR = opts.year, Y0 = Number(YEAR.slice(0, 4));
  const PREV = `${Y0 - 1}-${Y0}`, OLD = `${Y0 - 2}-${Y0 - 1}`;
  const TODAY = opts.today;
  const q = (t, p) => db.query(t, p);

  const classes = (await q('SELECT * FROM classes WHERE school_id=$1 AND academic_year=$2 ORDER BY level, name', [sid, YEAR])).rows
    .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
  const subjects = (await q('SELECT * FROM subjects WHERE school_id=$1 ORDER BY name', [sid])).rows;
  const subj = (re) => subjects.find((s) => re.test(s.name));
  const S = { ar: subj(/arabe/i), fr: subj(/fran/i), math: subj(/math/i), sci: subj(/scien|éveil/i), hist: subj(/hist/i), civ: subj(/civi/i), art: subj(/art/i), sport: subj(/physique|sport/i) };

  // ---------- Salles : une salle de classe par classe + terrain de sport ----------
  let rooms = (await q('SELECT * FROM rooms WHERE school_id=$1 ORDER BY name', [sid])).rows;
  const classRooms = rooms.filter((r) => r.type === 'Classe');
  for (let i = classRooms.length; i < classes.length; i++) {
    const r = (await q(`INSERT INTO rooms (school_id,name,capacity,type) VALUES ($1,$2,30,'Classe') RETURNING *`, [sid, `Salle ${300 + i} (2e étage)`])).rows[0];
    classRooms.push(r);
  }
  let field = rooms.find((r) => r.type === 'Sport');
  if (!field) field = (await q(`INSERT INTO rooms (school_id,name,capacity,type) VALUES ($1,'Terrain de sport',60,'Sport') RETURNING *`, [sid])).rows[0];
  const lab = rooms.find((r) => r.type === 'Informatique');
  rooms = (await q('SELECT * FROM rooms WHERE school_id=$1', [sid])).rows;

  // ---------- Enseignants : affectations existantes + généralistes + EPS + arts ----------
  const existingTeachers = (await q("SELECT id, name FROM users WHERE school_id=$1 AND role='TEACHER'", [sid])).rows;
  const assign = (await q('SELECT tc.teacher_id, tc.class_id, ts.subject_id FROM teacher_classes tc JOIN teacher_subjects ts ON ts.teacher_id=tc.teacher_id WHERE tc.school_id=$1', [sid])).rows;
  const mkTeacher = async (name, email) => (await q(`INSERT INTO users (school_id,name,email,password_hash,role,phone) VALUES ($1,$2,$3,$4,'TEACHER',$5) RETURNING id`,
    [sid, name, email, opts.hash, `+216 9${Math.floor(R() * 9)} ${100 + Math.floor(R() * 899)} ${100 + Math.floor(R() * 899)}`])).rows[0].id;
  const usedNames = new Set(existingTeachers.map((t) => t.name));
  const personName = (female) => { let n; do { n = `${female ? 'Mme' : 'M.'} ${pick(female ? GIRLS : BOYS)} ${pick(LAST)}`; } while (usedNames.has(n)); usedNames.add(n); return n; };
  const generalists = {};
  for (const c of classes) {
    const n = personName(R() < 0.6);
    generalists[c.id] = await mkTeacher(n, `${ascii(n.replace(/^(Mme|M\.) /, ''))}@${opts.domain}`);
    if (!c.main_teacher_id) await q('UPDATE classes SET main_teacher_id=$1 WHERE id=$2', [generalists[c.id], c.id]);
  }
  const nSport = personName(false), nArt = personName(true);
  const sportT = await mkTeacher(nSport, `${ascii(nSport.replace(/^(Mme|M\.) /, ''))}@${opts.domain}`);
  const artT = await mkTeacher(nArt, `${ascii(nArt.replace(/^(Mme|M\.) /, ''))}@${opts.domain}`);
  const teacherOf = (c, s) => {
    if (S.sport && s.id === S.sport.id) return sportT;
    if (S.art && s.id === S.art.id) return artT;
    const a = assign.find((x) => x.class_id === c.id && x.subject_id === s.id);
    return a ? a.teacher_id : generalists[c.id];
  };
  // Les affectations reflètent l'emploi du temps (périmètre des enseignants)
  const tc = new Set(), ts = new Set();
  for (const c of classes) for (const s of subjects) { const t = teacherOf(c, s); tc.add(`${t}|${c.id}`); ts.add(`${t}|${s.id}`); }
  for (const k of tc) { const [t, c] = k.split('|'); await q('INSERT INTO teacher_classes (school_id,teacher_id,class_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [sid, t, c]); }
  for (const k of ts) { const [t, s] = k.split('|'); await q('INSERT INTO teacher_subjects (school_id,teacher_id,subject_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [sid, t, s]); }

  // ---------- Emploi du temps (créneaux d'1 h, sans conflit enseignant / salle / classe) ----------
  const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const grid = [];
  for (const d of DAYS) {
    for (const h of ['08:00', '09:00', '10:00', '11:00']) grid.push([d, h]);
    if (!['Mercredi', 'Samedi'].includes(d)) for (const h of ['14:00', '15:00']) grid.push([d, h]);
  }
  const existing = (await q('SELECT * FROM schedule_slots WHERE school_id=$1 AND academic_year=$2', [sid, YEAR])).rows;
  const busy = existing.map((e) => ({ d: e.day_of_week, s: toMin(e.start_time), e: toMin(e.end_time), c: e.class_id, t: e.teacher_id, r: e.room_id }));
  const free = (d, s, e, c, t, r) => !busy.some((b) => b.d === d && b.s < e && b.e > s && (b.c === c || b.t === t || b.r === r));
  const weekly = [[S.ar, 6], [S.fr, 6], [S.math, 6], [S.sci, 3], [S.hist, 2], [S.civ, 2], [S.art, 1], [S.sport, 2]].filter(([s]) => s);
  const rows = [];
  classes.forEach((c, ci) => {
    const home = classRooms[ci % classRooms.length].id;
    for (const [s, hours] of weekly) {
      const already = existing.filter((e) => e.class_id === c.id && e.subject_id === s.id).reduce((a, e) => a + (toMin(e.end_time) - toMin(e.start_time)) / 60, 0);
      for (let k = Math.round(already); k < hours; k++) {
        const t = teacherOf(c, s);
        const room = s === S.sport ? field.id : (s === S.sci && lab && R() < 0.4 ? lab.id : home);
        const order = grid.map((g) => [R(), g]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
        const slot = order.find(([d, h]) => free(d, toMin(h), toMin(h) + 60, c.id, t, room));
        if (!slot) continue;
        const [d, h] = slot;
        busy.push({ d, s: toMin(h), e: toMin(h) + 60, c: c.id, t, r: room });
        rows.push([sid, YEAR, c.id, s.id, t, room, d, h, `${String(Number(h.slice(0, 2)) + 1).padStart(2, '0')}:00`]);
      }
    }
  });
  await insertMany(db, 'schedule_slots', ['school_id', 'academic_year', 'class_id', 'subject_id', 'teacher_id', 'room_id', 'day_of_week', 'start_time', 'end_time'], rows);

  // ---------- Élèves : on complète chaque classe ----------
  const cur = (await q("SELECT * FROM students WHERE school_id=$1 AND status='ACTIF'", [sid])).rows;
  const ability = {};
  const allStudents = cur.map((s) => ({ id: s.id, classId: s.class_id, level: LEVELS.indexOf(classes.find((c) => c.id === s.class_id)?.level), existing: true }));
  for (const s of allStudents) ability[s.id] = clamp(12.8 + normal() * 2.2, 8, 19);
  let mat = (await q("SELECT COALESCE(max(value),0)::int AS v FROM counters WHERE school_id=$1 AND key=$2", [sid, `matricule:${Y0}`])).rows[0].v;
  const newStudents = [];
  for (const c of classes) {
    const target = opts.targets?.[c.name] ?? Math.round(c.max_capacity * (0.7 + R() * 0.2));
    const have = allStudents.filter((s) => s.classId === c.id).length;
    for (let k = have; k < Math.min(target, c.max_capacity); k++) {
      const female = R() < 0.5;
      const lvl = LEVELS.indexOf(c.level);
      const id = randomUUID();
      const first = pick(female ? GIRLS : BOYS), last = pick(LAST);
      const r = R();
      const entry = lvl === 0 ? Y0 : r < 0.85 ? Y0 - Math.min(lvl, 2) : r < 0.95 ? Y0 - 1 : Y0;
      ability[id] = clamp(12.3 + normal() * 3, 4, 19.5);
      const city = pick(opts.cities);
      const stu = { id, classId: c.id, level: lvl, first, last, female, entry, city, decliner: R() < 0.08, payer: R(), parentFirst: pick(R() < 0.5 ? GIRLS : BOYS) };
      newStudents.push(stu); allStudents.push(stu);
    }
  }
  const stuRows = newStudents.map((s) => {
    mat += 1;
    return [s.id, sid, `MAT-${Y0}-${String(mat).padStart(3, '0')}`, s.first, s.last, `${Y0 - 6 - s.level}-${String(1 + Math.floor(R() * 12)).padStart(2, '0')}-${String(1 + Math.floor(R() * 28)).padStart(2, '0')}`,
      s.female ? 'F' : 'M', YEAR, s.classId, `${s.parentFirst} ${s.last}`, `parent.${ascii(s.first)}.${ascii(s.last)}@${opts.domain}`, `+216 2${Math.floor(R() * 9)} ${100 + Math.floor(R() * 899)} ${100 + Math.floor(R() * 899)}`,
      `${1 + Math.floor(R() * 120)} rue ${pick(['de la Liberté', 'Ibn Sina', 'des Jasmins', 'de Carthage', 'Farhat Hached'])}, ${s.city}`, R() < 0.06 ? pick(['Asthme léger', 'Allergie aux arachides', 'Port de lunettes']) : null,
      `${Y0}-09-${String(1 + Math.floor(R() * 14)).padStart(2, '0')}`, 'ACTIF'];
  });
  await insertMany(db, 'students', ['id', 'school_id', 'matricule', 'first_name', 'last_name', 'birth_date', 'gender', 'academic_year', 'class_id', 'parent_name', 'parent_email', 'parent_phone', 'address', 'medical_notes', 'registration_date', 'status'], stuRows);
  await q(`INSERT INTO counters (school_id,key,value) VALUES ($1,$2,$3) ON CONFLICT (school_id,key) DO UPDATE SET value=GREATEST(counters.value, EXCLUDED.value)`, [sid, `matricule:${Y0}`, mat]);

  // Comptes parents (≈ 1 famille sur 2) — même mot de passe de démonstration
  const parents = [];
  const parentRows = [];
  for (const s of newStudents) {
    if (R() > 0.5) continue;
    const pid = randomUUID();
    s.parentId = pid; s.reader = R() > 0.25;
    parents.push(s);
    parentRows.push([pid, sid, `${s.parentFirst} ${s.last}`, `parent.${ascii(s.first)}.${ascii(s.last)}.${s.id.slice(0, 4)}@${opts.domain}`, opts.hash, 'PARENT', s.id,
      s.reader || R() < 0.5 ? new Date(Date.now() - Math.floor(R() * 15) * 864e5) : null]);
  }
  await insertMany(db, 'users', ['id', 'school_id', 'name', 'email', 'password_hash', 'role', 'linked_student_id', 'last_login_at'], parentRows);

  // ---------- Historique des inscriptions sur 3 années + élèves sortis ----------
  const enr = [];
  const prevStudents = [];
  for (const s of allStudents) {
    const entry = s.entry ?? (s.level > 0 ? Y0 - 1 : Y0);
    s.entry = entry;
    const exists = (await q('SELECT 1 FROM enrollments WHERE student_id=$1 AND academic_year=$2', [s.id, YEAR])).rowCount;
    if (!exists) enr.push([sid, s.id, s.classId, YEAR, 'ACTIF']);
    for (const [y, back] of [[PREV, 1], [OLD, 2]]) if (s.level - back >= 0 && entry <= Y0 - back) { enr.push([sid, s.id, null, y, 'ACTIF']); if (back === 1) prevStudents.push(s); }
  }
  const ghosts = [];
  const mkGhost = async (rowsY, gradYear) => {
    const id = randomUUID(); const female = R() < 0.5;
    await q(`INSERT INTO students (id,school_id,matricule,first_name,last_name,gender,academic_year,status,address,registration_date) VALUES ($1,$2,$3,$4,$5,$6,$7,'RADIE',$8,$9)`,
      [id, sid, `MAT-${Y0 - 2}-H${String(ghosts.length + 1).padStart(3, '0')}`, pick(female ? GIRLS : BOYS), pick(LAST), female ? 'F' : 'M', gradYear, `${pick(opts.cities)}`, `${Y0 - 2}-09-05`]);
    for (const [y, st] of rowsY) enr.push([sid, id, null, y, st]);
    ghosts.push({ id, years: rowsY.filter((r) => r[1] === 'ACTIF').map((r) => r[0]) });
  };
  const cm2 = Math.round((allStudents.filter((s) => s.level === 4).length || 20) * 0.9);
  for (let i = 0; i < cm2; i++) await mkGhost([[OLD, 'ACTIF'], [PREV, 'ACTIF']], PREV);             // CM2 l'an dernier, partis au collège
  for (let i = 0; i < cm2 - 2; i++) await mkGhost([[OLD, 'ACTIF']], OLD);                           // CM2 il y a deux ans
  for (let i = 0; i < opts.departures; i++) await mkGhost([[OLD, 'ACTIF'], [PREV, 'RADIE']], PREV);  // départs / abandons
  for (let i = 0; i < Math.ceil(opts.departures / 2); i++) await mkGhost([[PREV, 'ACTIF'], [YEAR, 'RADIE']], YEAR);
  await insertMany(db, 'enrollments', ['school_id', 'student_id', 'class_id', 'academic_year', 'status'], enr);

  // ---------- Notes : année précédente (3 trimestres) + 1er trimestre en cours ----------
  const grades = [];
  const sc = (ab) => Math.round(clamp(ab + normal() * 2, 0, 20) * 4) / 4;
  const termDates = { 'Trimestre 1': `${Y0 - 1}-11-20`, 'Trimestre 2': `${Y0}-02-25`, 'Trimestre 3': `${Y0}-05-20` };
  for (const s of prevStudents) {
    const ab = s.decliner ? ability[s.id] + 3 : ability[s.id] + normal() * 0.5;
    for (const sub of subjects) for (const [t, d] of Object.entries(termDates)) {
      grades.push([sid, s.id, sub.id, null, t, PREV, 'Contrôle Continu', sc(ab), 1, d]);
      grades.push([sid, s.id, sub.id, null, t, PREV, 'Examen Trimestriel', sc(ab), 2, addDays(d, 10)]);
    }
  }
  for (const s of newStudents) {
    for (const sub of subjects) {
      grades.push([sid, s.id, sub.id, s.classId, 'Trimestre 1', YEAR, 'Contrôle Continu', sc(ability[s.id]), 1, weekday(`${Y0}-10-${String(10 + Math.floor(R() * 15)).padStart(2, '0')}`)]);
      if (R() < 0.8) grades.push([sid, s.id, sub.id, s.classId, 'Trimestre 1', YEAR, 'Contrôle Continu', sc(ability[s.id]), 1, weekday(`${Y0}-11-${String(3 + Math.floor(R() * 15)).padStart(2, '0')}`)]);
    }
  }
  await insertMany(db, 'grades', ['school_id', 'student_id', 'subject_id', 'class_id', 'term', 'academic_year', 'exam_type', 'score', 'coefficient', 'grade_date'], grades);

  // ---------- Absences (corrélées aux résultats) ----------
  const absRows = [];
  const days = []; for (let d = `${Y0}-09-16`; d < TODAY; d = addDays(d, 1)) if (new Date(`${d}T12:00:00Z`).getUTCDay() !== 0) days.push(d);
  const prevDays = []; for (let d = `${Y0 - 1}-09-16`; d < `${Y0}-06-25`; d = addDays(d, 3)) if (new Date(`${d}T12:00:00Z`).getUTCDay() !== 0) prevDays.push(d);
  for (const s of newStudents) {
    let n = Math.round(Math.max(0, (12.5 - ability[s.id]) * 0.7 + R() * 2.5 - 0.8));
    if (s.decliner) n += 3;
    for (let k = 0; k < Math.min(n, 10); k++) {
      const r = R();
      const status = r < 0.5 ? 'JUSTIFIEE' : r < 0.62 ? 'EN_ATTENTE_VALIDATION' : 'NON_JUSTIFIEE';
      absRows.push([sid, s.id, pick(days), pick([1, 2, 2, 4]), YEAR, status === 'JUSTIFIEE', status !== 'NON_JUSTIFIEE' ? pick(['Certificat médical', 'Raison familiale', 'Rendez-vous médical']) : null, status]);
    }
  }
  for (const s of prevStudents) for (let k = 0; k < Math.floor(R() * 4); k++) absRows.push([sid, s.id, pick(prevDays), pick([2, 4]), PREV, true, 'Certificat médical', 'JUSTIFIEE']);
  await insertMany(db, 'absences', ['school_id', 'student_id', 'absence_date', 'duration_hours', 'academic_year', 'is_justified', 'justification_reason', 'status'], absRows);

  // ---------- Paiements (année en cours + 2 années précédentes) ----------
  const plans = Object.fromEntries((await q('SELECT * FROM fee_plans WHERE school_id=$1', [sid])).rows.map((p) => [p.academic_year, p]));
  for (const [y, f] of [[PREV, [230, 470, 470, 470]], [OLD, [220, 450, 450, 450]]]) {
    if (!plans[y]) await q('INSERT INTO fee_plans (school_id,academic_year,registration_fee,term1_fee,term2_fee,term3_fee) VALUES ($1,$2,$3,$4,$5,$6)', [sid, y, ...f]);
  }
  const fee = (y) => plans[y] || { registration_fee: y === PREV ? 230 : 220, term1_fee: y === PREV ? 470 : 450 };
  let rec = { [Y0]: (await q("SELECT COALESCE(max(value),0)::int AS v FROM counters WHERE school_id=$1 AND key=$2", [sid, `receipt:${Y0}`])).rows[0].v, [Y0 - 1]: 0, [Y0 - 2]: 0 };
  const methods = ['Espèces', 'Espèces', 'Virement bancaire', 'Mobile Money', 'Chèque'];
  const payRows = [];
  const pay = (stu, y, amount, date, tranche) => {
    const yy = Number(y.slice(0, 4)); rec[yy] += 1;
    payRows.push([sid, `REC-${yy}-${String(rec[yy] + 100).padStart(5, '0')}`, stu, y, amount, date, pick(methods), tranche, 'PAYE']);
  };
  const histPay = (id, y, payer) => {
    const f = fee(y), yy = Number(y.slice(0, 4)), t = f.term1_fee;
    if (payer < 0.97) pay(id, y, f.registration_fee, weekday(`${yy}-09-0${2 + Math.floor(R() * 7)}`), 'Frais Inscription');
    [[`${yy}-10-1`, 'Trimestre 1'], [`${yy + 1}-01-1`, 'Trimestre 2'], [`${yy + 1}-04-1`, 'Trimestre 3']].forEach(([d, tr], i) => {
      if (payer < 0.94 - i * 0.03) pay(id, y, t, weekday(`${d}${Math.floor(R() * 9)}`), tr);
    });
  };
  for (const s of allStudents) {
    s.payer = s.payer ?? R();
    for (const [y, back] of [[PREV, 1], [OLD, 2]]) if (s.level - back >= 0 && s.entry <= Y0 - back) histPay(s.id, y, s.payer);
  }
  for (const g of ghosts) for (const y of g.years) histPay(g.id, y, R());
  const curFee = plans[YEAR];
  for (const s of newStudents) {
    if (!curFee) break;
    if (s.payer < 0.93) pay(s.id, YEAR, curFee.registration_fee, weekday(`${Y0}-09-0${2 + Math.floor(R() * 7)}`), 'Frais Inscription');
    if (s.payer < 0.62) pay(s.id, YEAR, curFee.term1_fee, weekday(`${Y0}-10-${String(5 + Math.floor(R() * 20)).padStart(2, '0')}`), 'Trimestre 1');
    else if (s.payer < 0.75) pay(s.id, YEAR, Math.round(curFee.term1_fee / 2), weekday(`${Y0}-10-${String(10 + Math.floor(R() * 15)).padStart(2, '0')}`), 'Trimestre 1');
    if (s.payer < 0.08) pay(s.id, YEAR, curFee.term2_fee, weekday(`${Y0}-11-${String(2 + Math.floor(R() * 15)).padStart(2, '0')}`), 'Trimestre 2');
  }
  await insertMany(db, 'payments', ['school_id', 'receipt_number', 'student_id', 'academic_year', 'amount', 'payment_date', 'payment_method', 'tranche', 'status'], payRows);
  for (const [yy, v] of Object.entries(rec)) {
    await q(`INSERT INTO counters (school_id,key,value) VALUES ($1,$2,$3) ON CONFLICT (school_id,key) DO UPDATE SET value=GREATEST(counters.value, EXCLUDED.value)`, [sid, `receipt:${yy}`, v]);
  }

  // ---------- Contrôles, devoirs surveillés, examens, oraux (passés et à venir) ----------
  const evalRows = [];
  const plan = [
    [S.math, 'CONTROLE', `${Y0}-10-14`, 'Contrôle n°1 – Numération', '08:00', 60], [S.ar, 'CONTROLE', `${Y0}-10-21`, 'Contrôle n°1 – Lecture', '09:00', 60],
    [S.fr, 'ORAL', `${Y0}-11-18`, 'Oral – Récitation', '10:00', 30], [S.ar, 'DEVOIR_SURVEILLE', `${Y0}-11-27`, 'Devoir surveillé – Grammaire', '08:00', 90],
    [S.fr, 'CONTROLE', `${Y0}-12-01`, 'Contrôle – Conjugaison', '09:00', 60], [S.math, 'DEVOIR_SURVEILLE', `${Y0}-12-03`, 'Devoir surveillé – Géométrie', '08:00', 90],
    [S.sci, 'CONTROLE', `${Y0}-12-04`, 'Contrôle – Le corps humain', '10:00', 60],
    [S.ar, 'EXAMEN', `${Y0}-12-08`, 'Examen du 1er trimestre – Arabe', '08:00', 120], [S.math, 'EXAMEN', `${Y0}-12-09`, 'Examen du 1er trimestre – Mathématiques', '08:00', 120],
    [S.fr, 'EXAMEN', `${Y0}-12-10`, 'Examen du 1er trimestre – Français', '08:00', 120], [S.sci, 'EXAMEN', `${Y0}-12-11`, 'Examen du 1er trimestre – Éveil scientifique', '08:00', 90]
  ].filter((p) => p[0]);
  classes.forEach((c, ci) => {
    for (const [s, type, d, title, h, dur] of plan) {
      const date = weekday(type === 'EXAMEN' ? d : addDays(d, ci % 2));
      evalRows.push([sid, title, type, c.id, s.id, teacherOf(c, s), null, date, h, dur, 'Trimestre 1', YEAR, type === 'EXAMEN' ? 'Programme du trimestre. Apporter le matériel habituel.' : '']);
    }
    if (c.level === 'CM2' && S.fr) evalRows.push([sid, 'Oral de synthèse – Projet de fin de cycle', 'ORAL_SYNTHESE', c.id, S.fr.id, teacherOf(c, S.fr), null, weekday(`${Y0}-12-15`), '09:00', 30, 'Trimestre 1', YEAR, 'Présentation orale de 10 minutes devant un jury.']);
  });
  await insertMany(db, 'evaluations', ['school_id', 'title', 'eval_type', 'class_id', 'subject_id', 'teacher_id', 'room_id', 'eval_date', 'start_time', 'duration_minutes', 'term', 'academic_year', 'description'], evalRows);

  // ---------- Calendrier scolaire ----------
  const events = [
    ['Vacances de mi-trimestre', 'VACANCES', `${Y0}-10-27`, `${Y0}-11-02`], ['Réunion parents – enseignants', 'REUNION', `${Y0}-12-05`, `${Y0}-12-05`],
    ['Sortie pédagogique : musée de Sousse', 'SORTIE', `${Y0}-12-12`, `${Y0}-12-12`], ['Conseil de classe du 1er trimestre', 'REUNION', `${Y0}-12-17`, `${Y0}-12-17`],
    ["Vacances d'hiver", 'VACANCES', `${Y0}-12-20`, `${Y0 + 1}-01-03`], ['Fête de la Révolution et de la Jeunesse', 'FERIE', `${Y0 + 1}-01-14`, `${Y0 + 1}-01-14`],
    ['Journée portes ouvertes', 'EVENEMENT', `${Y0 + 1}-02-06`, `${Y0 + 1}-02-06`], ['Fête de l’Indépendance', 'FERIE', `${Y0 + 1}-03-20`, `${Y0 + 1}-03-20`],
    ['Vacances de printemps', 'VACANCES', `${Y0 + 1}-03-21`, `${Y0 + 1}-04-05`]
  ];
  await insertMany(db, 'school_events', ['school_id', 'title', 'event_type', 'start_date', 'end_date', 'academic_year', 'description'],
    events.map(([t, ty, s, e]) => [sid, t, ty, s, e, YEAR, '']));

  // ---------- Devoirs supplémentaires (passés notés + à venir) ----------
  const hwPlan = [[S.math, 'Problèmes de partage', -12, true], [S.ar, 'Lecture et questions de compréhension', -6, false], [S.fr, 'Conjugaison : le présent de l’indicatif', 4, false], [S.sci, 'Exposé : la germination', 9, false]].filter((h) => h[0]);
  for (const c of classes) {
    for (const [s, title, delta, corr] of hwPlan) {
      const id = randomUUID();
      const due = weekday(addDays(TODAY, delta));
      await q(`INSERT INTO homeworks (id,school_id,title,description,subject_id,class_id,teacher_id,due_date,academic_year,attachments,correction_file,correction_published,max_score)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,20)`,
      [id, sid, title, 'Consignes détaillées dans la fiche jointe. Soignez la présentation.', s.id, c.id, teacherOf(c, s), due, YEAR, [`Fiche_${ascii(title).slice(0, 20)}.pdf`], corr ? `Corrige_${ascii(title).slice(0, 20)}.pdf` : null, corr]);
      if (delta >= 0) continue;
      const subs = newStudents.filter((st) => st.classId === c.id && R() < (ability[st.id] > 10 ? 0.9 : 0.6)).map((st) => {
        const late = R() < 0.1;
        const graded = delta < -8;
        return [sid, id, st.id, new Date(new Date(`${due}T10:00:00Z`).getTime() + (late ? 2 : -1) * 864e5).toISOString(), 'Travail rendu.', `Devoir_${ascii(st.first)}.pdf`,
          graded ? sc(ability[st.id]) : null, graded ? pick(['Bon travail', 'Peut mieux faire', 'Très bien', 'Soigne la présentation']) : null, graded ? new Date().toISOString() : null, late];
      });
      await insertMany(db, 'homework_submissions', ['school_id', 'homework_id', 'student_id', 'submitted_at', 'content', 'file_name', 'score', 'teacher_feedback', 'graded_at', 'is_late'], subs);
    }
  }

  // ---------- Messagerie : enseignants → parents (lus / non lus) et demandes des parents ----------
  const staff = (await q("SELECT id, name, role FROM users WHERE school_id=$1 AND role IN ('ADMIN','DIRECTOR')", [sid])).rows;
  const admin = staff.find((u) => u.role === 'DIRECTOR') || staff[0];
  const tNames = Object.fromEntries((await q("SELECT id, name FROM users WHERE school_id=$1 AND role='TEACHER'", [sid])).rows.map((t) => [t.id, t.name]));
  const msgRows = [];
  for (const p of parents) {
    const tId = generalists[p.classId];
    const sent = new Date(Date.now() - Math.floor(2 + R() * 40) * 864e5);
    msgRows.push([sid, tId, tNames[tId], 'TEACHER', p.parentId, `${p.parentFirst} ${p.last}`, 'PARENT', p.id, `Suivi scolaire de ${p.first}`,
      `Bonjour,\n\nJe souhaitais faire le point sur le travail de ${p.first} ce mois-ci. N'hésitez pas à me contacter.\n\nCordialement.`, sent.toISOString(), p.reader && R() < 0.9 ? new Date(sent.getTime() + 864e5).toISOString() : null]);
    if (!p.reader) msgRows.push([sid, admin.id, admin.name, admin.role, p.parentId, `${p.parentFirst} ${p.last}`, 'PARENT', p.id, 'Rappel : documents à fournir',
      'Merci de déposer le certificat de vaccination au secrétariat.', new Date(Date.now() - Math.floor(R() * 20) * 864e5).toISOString(), null]);
    if (R() < 0.15) {
      const sentP = new Date(Date.now() - Math.floor(1 + R() * 25) * 864e5);
      msgRows.push([sid, p.parentId, `${p.parentFirst} ${p.last}`, 'PARENT', admin.id, admin.name, admin.role, p.id, pick(['Demande de rendez-vous', 'Question sur la cantine', 'Réclamation : note contestée', "Demande d'échéancier de paiement"]),
        'Bonjour, je souhaiterais vous faire part d’une demande concernant mon enfant. Merci de me recontacter.', sentP.toISOString(), R() < 0.7 ? new Date(sentP.getTime() + 36e5).toISOString() : null]);
      if (R() < 0.5) msgRows.push([sid, admin.id, admin.name, admin.role, p.parentId, `${p.parentFirst} ${p.last}`, 'PARENT', p.id, 'Re : votre demande',
        'Bonjour, nous avons bien reçu votre demande et nous vous proposons un rendez-vous la semaine prochaine.', new Date(sentP.getTime() + 864e5).toISOString(), p.reader ? new Date(sentP.getTime() + 2 * 864e5).toISOString() : null]);
    }
  }
  await insertMany(db, 'messages', ['school_id', 'sender_id', 'sender_name', 'sender_role', 'recipient_id', 'recipient_name', 'recipient_role', 'student_id', 'subject', 'body', 'sent_at', 'read_at'], msgRows);
  await q(`INSERT INTO notification_logs (school_id,recipient_name,recipient_contact,type,channel,summary) VALUES
    ($1,'Communauté scolaire','Tous','EVENEMENT','Push PWA','Calendrier : réunion parents – enseignants le ${Y0}-12-05.'),
    ($1,'Toutes les classes','Élèves et parents','EVALUATION','Push PWA','Examens du 1er trimestre programmés du ${Y0}-12-08 au ${Y0}-12-11.')`, [sid]);

  return { students: newStudents.length, parents: parents.length, slots: rows.length, grades: grades.length, payments: payRows.length, evaluations: evalRows.length };
}
