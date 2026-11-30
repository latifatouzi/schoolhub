// Module « Business Intelligence & Aide à la décision » — 10 tableaux de bord.
// Chaque indicateur est calculé en SQL pour l'école du jeton uniquement (school_id) et pour l'année demandée.
import { query } from '../config/db.js';
import { HttpError } from '../utils.js';

const YEAR_RE = /^\d{4}-\d{4}$/;
const levelRank = (name = '') => { const i = ['CP', 'CE1', 'CE2', 'CM1', 'CM2'].findIndex((l) => String(name).startsWith(l)); return i < 0 ? 99 : i; };
const r2 = (v) => (v == null || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 100) / 100);
const prevYear = (y) => { const a = Number(y.slice(0, 4)) - 1; return `${a}-${a + 1}`; };
const nextYear = (y) => { const a = Number(y.slice(0, 4)) + 1; return `${a}-${a + 1}`; };
// Ordre pédagogique des niveaux (CP → CM2), puis nom de classe
const LEVEL_ORDER = (col) => `array_position(ARRAY['CP','CE1','CE2','CM1','CM2','1ère année','2ème année','3ème année','4ème année','5ème année','6ème année'], ${col}), ${col}`;
const MIN = (t) => `(split_part(${t}.end_time,':',1)::int*60+split_part(${t}.end_time,':',2)::int-split_part(${t}.start_time,':',1)::int*60-split_part(${t}.start_time,':',2)::int)`;

async function yearOf(req) {
  if (YEAR_RE.test(String(req.query.academicYear || ''))) return String(req.query.academicYear);
  const r = (await query('SELECT max(academic_year) AS y FROM classes WHERE school_id=$1', [req.user.schoolId])).rows[0];
  if (r?.y) return r.y;
  const d = new Date(); const y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${y + 1}`;
}

function linreg(points) {
  const n = points.length;
  if (n < 2) return { a: 0, b: points[0]?.[1] || 0 };
  const sx = points.reduce((s, p) => s + p[0], 0), sy = points.reduce((s, p) => s + p[1], 0);
  const sxy = points.reduce((s, p) => s + p[0] * p[1], 0), sxx = points.reduce((s, p) => s + p[0] * p[0], 0);
  const a = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1);
  return { a, b: (sy - a * sx) / n };
}
function pearson(xs, ys) {
  const n = xs.length; if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); dx += (xs[i] - mx) ** 2; dy += (ys[i] - my) ** 2; }
  return dx && dy ? num / Math.sqrt(dx * dy) : null;
}

/** Moyennes générales (même calcul que les bulletins : notes pondérées par leur coefficient, puis matières par leur coefficient). */
async function averages(schoolId, year, term = null) {
  const params = [schoolId, year];
  if (term) params.push(term);
  const { rows } = await query(
    `WITH s AS (
       SELECT g.student_id, g.subject_id, sum(g.score*g.coefficient)/NULLIF(sum(g.coefficient),0) AS moy
         FROM grades g WHERE g.school_id=$1 AND g.academic_year=$2 ${term ? 'AND g.term=$3' : ''}
        GROUP BY g.student_id, g.subject_id)
     SELECT s.student_id, (sum(s.moy*sub.coefficient)/NULLIF(sum(sub.coefficient),0))::float AS moy
       FROM s JOIN subjects sub ON sub.id=s.subject_id AND sub.school_id=$1 GROUP BY s.student_id`, params);
  return Object.fromEntries(rows.map((r) => [r.student_id, r2(r.moy)]));
}

async function activeStudents(schoolId) {
  const { rows } = await query(
    `SELECT s.id, s.first_name, s.last_name, s.class_id, s.address, c.name AS class_name, c.level
       FROM students s LEFT JOIN classes c ON c.id=s.class_id WHERE s.school_id=$1 AND s.status='ACTIF'`, [schoolId]);
  return rows.map((s) => ({ ...s, name: `${s.first_name} ${s.last_name}` }));
}

/** Situation financière par élève : dû annuel, dû échu à ce jour (échéances : inscription, 15/10, 15/01, 15/04), payé. */
async function balances(schoolId, year) {
  const plan = (await query('SELECT * FROM fee_plans WHERE school_id=$1 AND academic_year=$2', [schoolId, year])).rows[0];
  const y0 = Number(year.slice(0, 4));
  const today = new Date().toISOString().slice(0, 10);
  const tranches = plan ? [
    [plan.registration_fee, `${y0}-09-01`], [plan.term1_fee, `${y0}-10-15`], [plan.term2_fee, `${y0 + 1}-01-15`], [plan.term3_fee, `${y0 + 1}-04-15`]
  ] : [];
  const annual = tranches.reduce((s, t) => s + Number(t[0]), 0);
  const due = tranches.filter((t) => t[1] <= today).reduce((s, t) => s + Number(t[0]), 0);
  const { rows } = await query(
    `SELECT s.id, s.first_name, s.last_name, s.parent_name, s.parent_phone, c.name AS class_name,
            COALESCE((SELECT sum(p.amount) FROM payments p WHERE p.school_id=$1 AND p.student_id=s.id AND p.academic_year=$2 AND p.status='PAYE'),0)::float AS paid
       FROM students s LEFT JOIN classes c ON c.id=s.class_id WHERE s.school_id=$1 AND s.status='ACTIF'`, [schoolId, year]);
  return { annual, due, rows: rows.map((r) => ({ ...r, name: `${r.first_name} ${r.last_name}`, annual, due, late: r2(Math.max(0, due - r.paid)), remaining: r2(Math.max(0, annual - r.paid)) })) };
}

async function enrollmentHistory(schoolId) {
  const { rows } = await query(
    `WITH e AS (SELECT e.*, (SELECT min(e2.academic_year) FROM enrollments e2 WHERE e2.student_id=e.student_id AND e2.school_id=e.school_id) AS first_year
                  FROM enrollments e WHERE e.school_id=$1)
     SELECT academic_year,
            count(*) FILTER (WHERE status='ACTIF')::int AS actifs,
            count(*) FILTER (WHERE status='ACTIF' AND academic_year=first_year)::int AS nouvelles,
            count(*) FILTER (WHERE status='ACTIF' AND academic_year<>first_year)::int AS reinscriptions,
            count(*) FILTER (WHERE status='RADIE')::int AS departs
       FROM e GROUP BY academic_year ORDER BY academic_year`, [schoolId]);
  return rows;
}
function forecast(hist, year) {
  const pts = hist.filter((h) => h.actifs > 0).map((h, i) => [i, h.actifs]);
  const { a, b } = linreg(pts);
  return { year: nextYear(year), value: Math.max(0, Math.round(a * pts.length + b)), trend: r2(a) };
}

// 1. Vue générale
export async function general(req, res) {
  const sid = req.user.schoolId, year = await yearOf(req);
  const totals = (await query(
    `SELECT (SELECT count(*) FROM students WHERE school_id=$1 AND status='ACTIF')::int AS students,
            (SELECT count(*) FROM users WHERE school_id=$1 AND role='TEACHER' AND is_active)::int AS teachers,
            (SELECT count(*) FROM classes WHERE school_id=$1 AND academic_year=$2)::int AS classes,
            (SELECT COALESCE(sum(max_capacity),0) FROM classes WHERE school_id=$1 AND academic_year=$2)::int AS capacity,
            (SELECT count(*) FROM students WHERE school_id=$1 AND status='PRE_INSCRIPTION')::int AS pre`, [sid, year])).rows[0];
  const classes = (await query(
    `SELECT c.id, c.name, c.level, c.max_capacity AS capacity,
            (SELECT count(*) FROM students s WHERE s.school_id=c.school_id AND s.class_id=c.id AND s.status='ACTIF')::int AS students
       FROM classes c WHERE c.school_id=$1 AND c.academic_year=$2 ORDER BY ${LEVEL_ORDER('c.level')}, c.name`, [sid, year])).rows;
  const byLevel = {};
  for (const c of classes) byLevel[c.level] = (byLevel[c.level] || 0) + c.students;
  const alerts = [];
  for (const c of classes) {
    const t = c.students / c.capacity;
    if (t >= 0.95) alerts.push({ level: 'danger', text: `${c.name} est surchargée : ${c.students}/${c.capacity} élèves.` });
    else if (t < 0.6) alerts.push({ level: 'warning', text: `${c.name} est sous-remplie : ${c.students}/${c.capacity} élèves.` });
  }
  res.json({ year, totals, classes, byLevel: Object.entries(byLevel).map(([level, n]) => ({ level, n })), history: await enrollmentHistory(sid), alerts });
}

// 2. Financier
export async function finance(req, res) {
  const sid = req.user.schoolId, year = await yearOf(req);
  const b = await balances(sid, year);
  const expected = b.rows.length * b.annual, dueToDate = b.rows.length * b.due;
  const collected = b.rows.reduce((s, r) => s + r.paid, 0);
  const monthly = (await query(
    `SELECT to_char(payment_date,'YYYY-MM') AS month, sum(amount)::float AS total, count(*)::int AS n FROM payments
      WHERE school_id=$1 AND academic_year=$2 AND status='PAYE' GROUP BY 1 ORDER BY 1`, [sid, year])).rows;
  const methods = (await query(`SELECT payment_method AS method, sum(amount)::float AS total FROM payments WHERE school_id=$1 AND academic_year=$2 AND status='PAYE' GROUP BY 1 ORDER BY 2 DESC`, [sid, year])).rows;
  const byYear = (await query(`SELECT academic_year AS year, sum(amount)::float AS total FROM payments WHERE school_id=$1 AND status='PAYE' GROUP BY 1 ORDER BY 1`, [sid])).rows;
  // Prévision : tendance des 4 derniers mois, plafonnée au reste à encaisser
  const recent = monthly.slice(-4);
  const { a, b: b0 } = linreg(recent.map((m, i) => [i, m.total]));
  const last = monthly.length ? monthly[monthly.length - 1].month : `${year.slice(0, 4)}-09`;
  let left = Math.max(0, expected - collected);
  const forecastMonths = [1, 2, 3].map((k) => {
    const d = new Date(`${last}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + k);
    const v = Math.min(left, Math.max(0, a * (recent.length - 1 + k) + b0));
    left -= v;
    return { month: d.toISOString().slice(0, 7), value: r2(v) };
  });
  const late = b.rows.filter((r) => r.late > 0).sort((x, y) => y.late - x.late);
  res.json({ year, expected: r2(expected), dueToDate: r2(dueToDate), collected: r2(collected), remaining: r2(Math.max(0, expected - collected)),
    recoveryRate: dueToDate ? r2(Math.min(100, (collected / dueToDate) * 100)) : null, lateCount: late.length, late: late.slice(0, 30),
    monthly, forecast: forecastMonths, methods, byYear, hasFeePlan: b.annual > 0 });
}

// 3. Pédagogique
export async function pedagogy(req, res) {
  const sid = req.user.schoolId, year = await yearOf(req);
  const term = ['Trimestre 1', 'Trimestre 2', 'Trimestre 3'].includes(req.query.term) ? req.query.term : null;
  const students = await activeStudents(sid);
  const avg = await averages(sid, year, term);
  const withAvg = students.filter((s) => avg[s.id] != null).map((s) => ({ ...s, avg: avg[s.id] }));
  const group = (key) => {
    const g = {};
    for (const s of withAvg) (g[s[key] || '—'] ||= []).push(s.avg);
    return Object.entries(g).map(([name, v]) => ({ name, avg: r2(v.reduce((a, x) => a + x, 0) / v.length), success: r2((v.filter((x) => x >= 10).length / v.length) * 100), n: v.length }))
      .sort((a, b) => levelRank(a.name) - levelRank(b.name) || a.name.localeCompare(b.name));
  };
  const bySubject = (await query(
    `SELECT sub.name, (sum(g.score*g.coefficient)/NULLIF(sum(g.coefficient),0))::float AS avg,
            (100.0*avg(CASE WHEN g.score>=10 THEN 1 ELSE 0 END))::float AS success
       FROM grades g JOIN subjects sub ON sub.id=g.subject_id WHERE g.school_id=$1 AND g.academic_year=$2 ${term ? 'AND g.term=$3' : ''}
      GROUP BY sub.name ORDER BY avg DESC`, term ? [sid, year, term] : [sid, year])).rows.map((r) => ({ name: r.name, avg: r2(r.avg), success: r2(r.success) }));
  const evolution = [];
  for (const y of [prevYear(year), year]) {
    for (const t of ['Trimestre 1', 'Trimestre 2', 'Trimestre 3']) {
      const v = Object.values(await averages(sid, y, t)).filter((x) => x != null);
      evolution.push({ label: `${t.replace('Trimestre ', 'T')} ${y}`, avg: v.length ? r2(v.reduce((a, x) => a + x, 0) / v.length) : null });
    }
  }
  const prev = await averages(sid, prevYear(year)), cur = await averages(sid, year);
  const declining = students.filter((s) => prev[s.id] != null && cur[s.id] != null && cur[s.id] - prev[s.id] <= -1.5)
    .map((s) => ({ ...s, before: prev[s.id], now: cur[s.id], delta: r2(cur[s.id] - prev[s.id]) })).sort((a, b) => a.delta - b.delta);
  const all = withAvg.map((s) => s.avg);
  res.json({
    year, term, generalAvg: all.length ? r2(all.reduce((a, x) => a + x, 0) / all.length) : null,
    successRate: all.length ? r2((all.filter((x) => x >= 10).length / all.length) * 100) : null,
    failureRate: all.length ? r2((all.filter((x) => x < 10).length / all.length) * 100) : null,
    byClass: group('class_name'), byLevel: group('level'), bySubject, evolution,
    struggling: withAvg.filter((s) => s.avg < 10).sort((a, b) => a.avg - b.avg),
    support: [...withAvg.filter((s) => s.avg >= 10 && s.avg < 11).map((s) => ({ ...s, reason: 'Moyenne fragile (10–11)' })),
      ...declining.filter((s) => s.now >= 10).map((s) => ({ ...s, avg: s.now, reason: `Baisse de ${Math.abs(s.delta)} pt vs l'an dernier` }))],
    declining,
    distribution: [[0, 5], [5, 8], [8, 10], [10, 12], [12, 14], [14, 16], [16, 20.01]].map(([lo, hi]) => ({ range: `${lo}–${Math.min(20, Math.floor(hi))}`, n: all.filter((x) => x >= lo && x < hi).length }))
  });
}

// 4. Absences et retards
export async function absences(req, res) {
  const sid = req.user.schoolId, year = await yearOf(req);
  const y0 = Number(year.slice(0, 4));
  const start = new Date(`${y0}-09-15T00:00:00Z`), end = new Date(`${y0 + 1}-06-30T00:00:00Z`);
  const weeks = Math.max(1, (Math.min(Date.now(), end.getTime()) - start.getTime()) / (7 * 864e5));
  const hoursPerStudent = weeks * 30; // ~30 h de cours par semaine en primaire
  const students = await activeStudents(sid);
  const totals = (await query(
    `SELECT count(*)::int AS n, COALESCE(sum(duration_hours),0)::float AS hours,
            count(*) FILTER (WHERE status='JUSTIFIEE')::int AS justified,
            count(*) FILTER (WHERE status='NON_JUSTIFIEE')::int AS unjustified,
            count(*) FILTER (WHERE status='EN_ATTENTE_VALIDATION')::int AS pending
       FROM absences WHERE school_id=$1 AND academic_year=$2`, [sid, year])).rows[0];
  const byStudent = (await query(
    `SELECT a.student_id, count(*)::int AS n, sum(a.duration_hours)::float AS hours, count(*) FILTER (WHERE a.status<>'JUSTIFIEE')::int AS unjustified
       FROM absences a WHERE a.school_id=$1 AND a.academic_year=$2 GROUP BY a.student_id`, [sid, year])).rows;
  const map = Object.fromEntries(byStudent.map((r) => [r.student_id, r]));
  const cls = {};
  for (const s of students) {
    const c = (cls[s.class_name || '—'] ||= { name: s.class_name || '—', students: 0, hours: 0 });
    c.students += 1; c.hours += map[s.id]?.hours || 0;
  }
  const byClass = Object.values(cls).map((c) => ({ ...c, rate: r2((c.hours / (c.students * hoursPerStudent)) * 100) })).sort((a, b) => levelRank(a.name) - levelRank(b.name));
  const ranked = students.filter((s) => map[s.id]).map((s) => ({ ...s, n: map[s.id].n, hours: map[s.id].hours, unjustified: map[s.id].unjustified,
    rate: r2((map[s.id].hours / hoursPerStudent) * 100) })).sort((a, b) => b.hours - a.hours);
  const monthly = (await query(
    `SELECT to_char(absence_date,'YYYY-MM') AS month, count(*)::int AS n, sum(duration_hours)::float AS hours
       FROM absences WHERE school_id=$1 AND academic_year=$2 GROUP BY 1 ORDER BY 1`, [sid, year])).rows;
  const avg = await averages(sid, year);
  const points = students.filter((s) => avg[s.id] != null).map((s) => ({ x: map[s.id]?.hours || 0, y: avg[s.id], name: s.name }));
  const r = pearson(points.map((p) => p.x), points.map((p) => p.y));
  res.json({
    year, totals, rate: students.length ? r2((totals.hours / (students.length * hoursPerStudent)) * 100) : 0, weeks: r2(weeks),
    byClass, top: ranked.slice(0, 15), repeated: ranked.filter((s) => s.n >= 3), monthly,
    correlation: { r: r2(r), points, text: r == null ? 'Données insuffisantes pour conclure.' : r < -0.3 ? 'Corrélation négative nette : plus un élève s\'absente, plus sa moyenne baisse.' : r < -0.1 ? 'Légère tendance : les absences pèsent un peu sur les résultats.' : 'Pas de lien marqué entre absences et résultats sur cette période.' }
  });
}

// 5. Enseignants (ressources humaines)
export async function teachers(req, res) {
  const sid = req.user.schoolId, year = await yearOf(req);
  const load = (await query(
    `SELECT u.id, u.name, COALESCE(sum(${MIN('t')}),0)::float/60 AS hours, count(DISTINCT t.class_id)::int AS classes,
            (SELECT string_agg(s.name, ', ' ORDER BY s.name) FROM teacher_subjects ts JOIN subjects s ON s.id=ts.subject_id WHERE ts.teacher_id=u.id) AS subjects
       FROM users u LEFT JOIN schedule_slots t ON t.teacher_id=u.id AND t.school_id=u.school_id AND t.academic_year=$2
      WHERE u.school_id=$1 AND u.role='TEACHER' AND u.is_active GROUP BY u.id ORDER BY hours DESC`, [sid, year])).rows
    .map((t) => ({ ...t, hours: r2(t.hours), status: t.hours > 24 ? 'surcharge' : t.hours < 8 ? 'sous-charge' : 'normal' }));
  const bySubject = (await query(
    `SELECT s.name, count(DISTINCT ts.teacher_id)::int AS teachers,
            COALESCE((SELECT sum(${MIN('x')})::float/60 FROM schedule_slots x WHERE x.subject_id=s.id AND x.school_id=s.school_id AND x.academic_year=$2),0) AS hours
       FROM subjects s LEFT JOIN teacher_subjects ts ON ts.subject_id=s.id AND ts.school_id=s.school_id
      WHERE s.school_id=$1 GROUP BY s.id ORDER BY s.name`, [sid, year])).rows.map((r) => ({ ...r, hours: r2(r.hours) }));
  const byLevel = (await query(
    `SELECT c.level, count(DISTINCT x.teacher_id)::int AS teachers FROM classes c
       LEFT JOIN (SELECT class_id, teacher_id FROM teacher_classes WHERE school_id=$1
                  UNION SELECT id, main_teacher_id FROM classes WHERE school_id=$1 AND main_teacher_id IS NOT NULL
                  UNION SELECT class_id, teacher_id FROM schedule_slots WHERE school_id=$1) x ON x.class_id=c.id
      WHERE c.school_id=$1 AND c.academic_year=$2 GROUP BY c.level ORDER BY ${LEVEL_ORDER('c.level')}`, [sid, year])).rows;
  res.json({ year, load, bySubject, byLevel, avgHours: load.length ? r2(load.reduce((a, t) => a + t.hours, 0) / load.length) : 0,
    overloaded: load.filter((t) => t.status === 'surcharge'), underloaded: load.filter((t) => t.status === 'sous-charge'),
    note: "Les absences et remplacements d'enseignants ne sont pas encore saisis dans l'application : indicateur prévu en V2." });
}

// 6. Inscriptions et fidélisation
export async function enrollments(req, res) {
  const sid = req.user.schoolId, year = await yearOf(req);
  const hist = await enrollmentHistory(sid);
  hist.forEach((h, i) => { const p = hist[i - 1]; h.renewalRate = p && p.actifs ? r2((h.reinscriptions / p.actifs) * 100) : null; });
  const current = hist.find((h) => h.academic_year === year) || { actifs: 0, nouvelles: 0, reinscriptions: 0, departs: 0 };
  const origin = (await query(
    `SELECT COALESCE(NULLIF(trim(split_part(address, ',', array_length(string_to_array(address, ','),1))),''),'Non renseignée') AS city, count(*)::int AS n
       FROM students WHERE school_id=$1 AND status='ACTIF' GROUP BY 1 ORDER BY n DESC`, [sid])).rows;
  const departures = (await query(
    `SELECT s.first_name||' '||s.last_name AS name, e.academic_year, c.name AS class_name FROM enrollments e
       JOIN students s ON s.id=e.student_id LEFT JOIN classes c ON c.id=e.class_id
      WHERE e.school_id=$1 AND e.status='RADIE' ORDER BY e.academic_year DESC LIMIT 30`, [sid])).rows;
  const pre = (await query(`SELECT count(*)::int AS n FROM students WHERE school_id=$1 AND status='PRE_INSCRIPTION'`, [sid])).rows[0].n;
  res.json({ year, history: hist, current, origin, departures, preRegistrations: pre, forecast: forecast(hist, year) });
}

// 7. Communication avec les parents
export async function communication(req, res) {
  const sid = req.user.schoolId, year = await yearOf(req);
  const totals = (await query(
    `SELECT count(*)::int AS sent, count(read_at)::int AS read FROM messages
      WHERE school_id=$1 AND recipient_role='PARENT' AND is_draft=false`, [sid])).rows[0];
  const notif = (await query(`SELECT count(*)::int AS n FROM notification_logs WHERE school_id=$1`, [sid])).rows[0].n;
  const monthly = (await query(
    `SELECT to_char(sent_at,'YYYY-MM') AS month, count(*) FILTER (WHERE recipient_role='PARENT')::int AS to_parents,
            count(*) FILTER (WHERE sender_role='PARENT')::int AS from_parents
       FROM messages WHERE school_id=$1 AND is_draft=false AND sent_at IS NOT NULL GROUP BY 1 ORDER BY 1`, [sid])).rows;
  const parents = (await query(
    `SELECT u.id, u.name, u.last_login_at, u.linked_student_id,
            count(m.id)::int AS received, count(m.id) FILTER (WHERE m.read_at IS NULL)::int AS unread
       FROM users u LEFT JOIN messages m ON m.recipient_id=u.id AND m.school_id=u.school_id AND m.is_draft=false
      WHERE u.school_id=$1 AND u.role='PARENT' AND u.is_active GROUP BY u.id ORDER BY unread DESC`, [sid])).rows;
  const nonReaders = parents.filter((p) => p.unread >= 2 || !p.last_login_at);
  const requests = (await query(
    `SELECT m.id, m.subject, m.sent_at, m.sender_name AS parent, m.recipient_name AS addressee,
            EXISTS (SELECT 1 FROM messages r WHERE r.school_id=m.school_id AND r.sender_id=m.recipient_id AND r.recipient_id=m.sender_id
                      AND r.is_draft=false AND r.sent_at > m.sent_at) AS answered
       FROM messages m WHERE m.school_id=$1 AND m.sender_role='PARENT' AND m.is_draft=false ORDER BY m.sent_at DESC LIMIT 40`, [sid])).rows;
  const avg = await averages(sid, year);
  const reinforce = nonReaders.filter((p) => p.linked_student_id && avg[p.linked_student_id] != null && avg[p.linked_student_id] < 10)
    .map((p) => ({ ...p, childAvg: avg[p.linked_student_id] }));
  res.json({ year, sent: totals.sent, read: totals.read, readRate: totals.sent ? r2((totals.read / totals.sent) * 100) : null, notifications: notif,
    parents: parents.length, monthly, nonReaders, requests, openRequests: requests.filter((r) => !r.answered).length, reinforce });
}

// 8. Emplois du temps et ressources
export async function resources(req, res) {
  const sid = req.user.schoolId, year = await yearOf(req);
  const AVAILABLE = 36; // heures disponibles par salle et par semaine (6 jours × 6 h)
  const rooms = (await query(
    `SELECT r.id, r.name, r.type, r.capacity, r.is_available, COALESCE(sum(${MIN('t')}),0)::float/60 AS hours
       FROM rooms r LEFT JOIN schedule_slots t ON t.room_id=r.id AND t.school_id=r.school_id AND t.academic_year=$2
      WHERE r.school_id=$1 GROUP BY r.id ORDER BY r.name`, [sid, year])).rows
    .map((r) => ({ ...r, hours: r2(r.hours), rate: r2((r.hours / AVAILABLE) * 100) }));
  const conflicts = (await query(
    `SELECT a.day_of_week AS day, a.start_time, a.end_time, ca.name AS class_a, cb.name AS class_b,
            CASE WHEN a.teacher_id=b.teacher_id THEN 'Enseignant' WHEN a.room_id=b.room_id THEN 'Salle' ELSE 'Classe' END AS kind
       FROM schedule_slots a JOIN schedule_slots b ON a.id<b.id AND a.school_id=b.school_id AND a.academic_year=b.academic_year
            AND a.day_of_week=b.day_of_week AND a.start_time<b.end_time AND a.end_time>b.start_time
            AND (a.teacher_id=b.teacher_id OR a.room_id=b.room_id OR a.class_id=b.class_id)
       JOIN classes ca ON ca.id=a.class_id JOIN classes cb ON cb.id=b.class_id
      WHERE a.school_id=$1 AND a.academic_year=$2`, [sid, year])).rows;
  const days = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const perDay = (await query(
    `SELECT c.name AS class_name, t.day_of_week AS day, sum(${MIN('t')})::float/60 AS hours
       FROM schedule_slots t JOIN classes c ON c.id=t.class_id WHERE t.school_id=$1 AND t.academic_year=$2 GROUP BY 1, 2`, [sid, year])).rows;
  const byClass = {};
  for (const r of perDay) (byClass[r.class_name] ||= {})[r.day] = r2(r.hours);
  const balance = Object.entries(byClass).map(([name, d]) => {
    const v = days.map((k) => d[k] || 0); const m = v.reduce((a, b) => a + b, 0) / v.length;
    return { name, days: v, total: r2(v.reduce((a, b) => a + b, 0)), stdDev: r2(Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length)) };
  }).sort((a, b) => levelRank(a.name) - levelRank(b.name));
  const teacherHours = (await query(
    `SELECT u.name, COALESCE(sum(${MIN('t')}),0)::float/60 AS hours FROM users u
       LEFT JOIN schedule_slots t ON t.teacher_id=u.id AND t.school_id=u.school_id AND t.academic_year=$2
      WHERE u.school_id=$1 AND u.role='TEACHER' AND u.is_active GROUP BY u.id ORDER BY hours DESC`, [sid, year])).rows.map((t) => ({ ...t, hours: r2(t.hours) }));
  res.json({ year, available: AVAILABLE, rooms, underused: rooms.filter((r) => r.rate < 30), conflicts, days, balance, teacherHours,
    avgRate: rooms.length ? r2(rooms.reduce((a, r) => a + r.rate, 0) / rooms.length) : 0 });
}

// 9. Détection des risques (Early Warning System)
async function riskTable(sid, year) {
  const students = await activeStudents(sid);
  const cur = await averages(sid, year), prev = await averages(sid, prevYear(year));
  const abs = Object.fromEntries((await query(
    `SELECT student_id, count(*)::int AS n, sum(duration_hours)::float AS hours, count(*) FILTER (WHERE status<>'JUSTIFIEE')::int AS unjustified
       FROM absences WHERE school_id=$1 AND academic_year=$2 GROUP BY student_id`, [sid, year])).rows.map((r) => [r.student_id, r]));
  const fin = Object.fromEntries((await balances(sid, year)).rows.map((r) => [r.id, r]));
  return students.map((s) => {
    const m = cur[s.id], a = abs[s.id] || { n: 0, hours: 0, unjustified: 0 }, f = fin[s.id];
    const delta = m != null && prev[s.id] != null ? r2(m - prev[s.id]) : null;
    const lateShare = f && f.due ? f.late / f.due : 0;
    const reasons = [];
    let fail = 0, dropout = 0;
    if (m != null && m < 10) { fail += 45; reasons.push(`moyenne ${m}/20`); } else if (m != null && m < 11) { fail += 15; reasons.push(`moyenne fragile ${m}/20`); }
    if (delta != null && delta <= -1.5) { fail += 25; dropout += 15; reasons.push(`baisse de ${Math.abs(delta)} pt`); }
    if (a.hours >= 16) { fail += 20; dropout += 35; reasons.push(`${a.hours} h d'absence`); } else if (a.hours >= 8) { fail += 10; dropout += 20; reasons.push(`${a.hours} h d'absence`); }
    if (a.unjustified >= 3) { dropout += 20; reasons.push(`${a.unjustified} absences non justifiées`); }
    if (lateShare > 0.6) { dropout += 15; reasons.push('impayés importants'); }
    if (m != null && m < 9) dropout += 15;
    return { id: s.id, name: s.name, class_name: s.class_name, avg: m ?? null, delta, absenceHours: a.hours, absences: a.n, unjustified: a.unjustified,
      late: f?.late || 0, due: f?.due || 0, failRisk: Math.min(100, fail), dropoutRisk: Math.min(100, dropout), paymentRisk: r2(Math.min(100, lateShare * 100)), reasons };
  });
}
export async function risks(req, res) {
  const sid = req.user.schoolId, year = await yearOf(req);
  const t = await riskTable(sid, year);
  const failure = t.filter((s) => s.failRisk >= 45).sort((a, b) => b.failRisk - a.failRisk);
  const dropout = t.filter((s) => s.dropoutRisk >= 40).sort((a, b) => b.dropoutRisk - a.dropoutRisk);
  const combined = t.filter((s) => s.absenceHours >= 8 && s.delta != null && s.delta <= -1);
  const payment = t.filter((s) => s.paymentRisk >= 60).sort((a, b) => b.paymentRisk - a.paymentRisk);
  const alerts = [];
  if (failure.length) alerts.push({ level: 'danger', text: `${failure.length} élève(s) à risque d'échec : prévoir un soutien ou un entretien avec la famille.` });
  if (dropout.length) alerts.push({ level: 'danger', text: `${dropout.length} élève(s) présentent des signaux de décrochage.` });
  if (combined.length) alerts.push({ level: 'warning', text: `${combined.length} élève(s) cumulent absences répétées et baisse des résultats.` });
  if (payment.length) alerts.push({ level: 'warning', text: `${payment.length} famille(s) ont plus de 60 % des frais échus impayés.` });
  res.json({ year, total: t.length, failure, dropout, combined, payment, alerts });
}

// 10. Stratégie : prévisions, scénarios, besoins, comparaison pluriannuelle, recommandations
export async function strategy(req, res) {
  const sid = req.user.schoolId, year = await yearOf(req);
  const hist = (await enrollmentHistory(sid)).filter((h) => h.actifs > 0);
  const fc = forecast(hist, year);
  const plan = (await query('SELECT * FROM fee_plans WHERE school_id=$1 AND academic_year=$2', [sid, year])).rows[0];
  const feePerStudent = plan ? plan.registration_fee + plan.term1_fee + plan.term2_fee + plan.term3_fee : 0;
  const now = (await query(
    `SELECT (SELECT count(*) FROM classes WHERE school_id=$1 AND academic_year=$2)::int AS classes,
            (SELECT count(*) FROM rooms WHERE school_id=$1 AND type='Classe')::int AS rooms,
            (SELECT count(*) FROM users WHERE school_id=$1 AND role='TEACHER' AND is_active)::int AS teachers,
            (SELECT count(*) FROM students WHERE school_id=$1 AND status='ACTIF')::int AS students,
            (SELECT COALESCE(avg(max_capacity),25) FROM classes WHERE school_id=$1 AND academic_year=$2)::float AS class_size`, [sid, year])).rows[0];
  const size = Math.max(10, Math.round(now.class_size));
  const needClasses = Math.ceil(fc.value / size);
  const needs = { classes: needClasses, rooms: needClasses, teachers: needClasses + Math.ceil(needClasses / 3), classSize: size };
  needs.missingRooms = Math.max(0, needs.rooms - now.rooms);
  needs.missingTeachers = Math.max(0, needs.teachers - now.teachers);
  const revenueByYear = (await query(`SELECT academic_year AS year, sum(amount)::float AS total FROM payments WHERE school_id=$1 AND status='PAYE' GROUP BY 1 ORDER BY 1`, [sid])).rows;
  const gradesByYear = (await query(
    `SELECT academic_year AS year, (sum(score*coefficient)/NULLIF(sum(coefficient),0))::float AS avg,
            (100.0*avg(CASE WHEN score>=10 THEN 1 ELSE 0 END))::float AS success
       FROM grades WHERE school_id=$1 GROUP BY 1 ORDER BY 1`, [sid])).rows.map((g) => ({ ...g, avg: r2(g.avg), success: r2(g.success) }));
  const absByYear = (await query(`SELECT academic_year AS year, COALESCE(sum(duration_hours),0)::float AS hours FROM absences WHERE school_id=$1 GROUP BY 1 ORDER BY 1`, [sid])).rows;
  const b = await balances(sid, year);
  const collected = b.rows.reduce((s, r) => s + r.paid, 0), dueAll = b.rows.length * b.due;
  const recovery = dueAll ? Math.min(1, collected / dueAll) : 0.9;
  const risk = await riskTable(sid, year);
  const rec = [];
  if (fc.trend > 0 && (needs.missingRooms || needs.missingTeachers)) rec.push(`Les effectifs progressent (+${fc.trend} élève(s)/an) : prévoir ${needs.missingRooms} salle(s) et ${needs.missingTeachers} enseignant(s) supplémentaires pour ${fc.year}.`);
  else if (fc.trend > 0) rec.push(`Les effectifs progressent (+${fc.trend} élève(s)/an) : les salles et l'équipe actuelles suffisent pour ${fc.year} (${fc.value} élèves prévus) ; surveiller le remplissage des classes les plus chargées.`);
  else rec.push(`Les effectifs stagnent ou baissent : renforcer la communication (journée portes ouvertes, pré-inscriptions en ligne) avant ${fc.year}.`);
  if (recovery < 0.8) rec.push(`Taux de recouvrement de ${Math.round(recovery * 100)} % : proposer un échéancier mensuel et relancer les familles en retard.`);
  const nFail = risk.filter((r) => r.failRisk >= 45).length;
  if (nFail) rec.push(`${nFail} élève(s) à risque d'échec : organiser des séances de soutien ciblées et un entretien avec les familles.`);
  const nAbs = risk.filter((r) => r.absenceHours >= 8).length;
  if (nAbs) rec.push(`${nAbs} élève(s) dépassent 8 h d'absence : suivi hebdomadaire de l'assiduité et convocation des parents.`);
  if (gradesByYear.length >= 2) {
    const [p, c] = gradesByYear.slice(-2);
    rec.push(c.avg >= p.avg ? `Les résultats progressent (${p.avg} → ${c.avg}) : capitaliser sur les pratiques pédagogiques actuelles.`
      : `Les résultats reculent (${p.avg} → ${c.avg}) : analyser les matières en baisse avec l'équipe enseignante.`);
  }
  if (!plan) rec.push(`Aucun barème de frais n'est défini pour ${year} : saisissez-le dans « Gestion financière » pour activer les prévisions de recettes.`);
  res.json({ year, history: hist, forecast: fc, current: now, needs, feePerStudent, recoveryRate: r2(recovery * 100),
    expectedRevenue: r2(fc.value * feePerStudent * recovery), revenueByYear, gradesByYear, absByYear, recommendations: rec });
}

export const DASHBOARDS = { general, finance, pedagogy, absences, teachers, enrollments, communication, resources, risks, strategy };
export async function dashboard(req, res) {
  const fn = DASHBOARDS[req.params.name];
  if (!fn) throw new HttpError(404, 'Tableau de bord inconnu.');
  if (req.user.role === 'ACCOUNTANT' && req.params.name !== 'finance') throw new HttpError(403, 'Le comptable a accès au tableau de bord financier uniquement.');
  return fn(req, res);
}
