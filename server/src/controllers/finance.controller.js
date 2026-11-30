import { query, withTransaction } from '../config/db.js';
import { Payments } from '../models/index.js';
import { HttpError } from '../utils.js';
import { logAudit, notify, nextCounter } from '../services/audit.js';

const planToApi = (r, year) => {
  if (!r) return { id: null, academicYear: year, registrationFee: 0, term1Fee: 0, term2Fee: 0, term3Fee: 0, totalAnnual: 0 };
  return { id: r.id, academicYear: r.academic_year, registrationFee: r.registration_fee, term1Fee: r.term1_fee, term2Fee: r.term2_fee,
    term3Fee: r.term3_fee, totalAnnual: r.registration_fee + r.term1_fee + r.term2_fee + r.term3_fee };
};

export async function getFeePlan(req, res) {
  const year = String(req.query.academicYear || '');
  const { rows } = await query('SELECT * FROM fee_plans WHERE school_id=$1 AND academic_year=$2', [req.user.schoolId, year]);
  res.json(planToApi(rows[0], year));
}
export async function upsertFeePlan(req, res) {
  const b = req.body;
  const { rows } = await query(
    `INSERT INTO fee_plans (school_id, academic_year, registration_fee, term1_fee, term2_fee, term3_fee) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (school_id, academic_year) DO UPDATE SET registration_fee=$3, term1_fee=$4, term2_fee=$5, term3_fee=$6 RETURNING *`,
    [req.user.schoolId, b.academicYear, b.registrationFee, b.term1Fee, b.term2Fee, b.term3Fee]);
  await logAudit(req.user, 'MODIFICATION', 'FeePlan', rows[0].id, `Mise à jour du barème de frais ${b.academicYear}`);
  res.json(planToApi(rows[0], b.academicYear));
}

export async function listPayments(req, res) {
  const { role, schoolId, linkedStudentId } = req.user;
  const year = /^\d{4}-\d{4}$/.test(String(req.query.academicYear || '')) ? String(req.query.academicYear) : null;
  if (role === 'ADMIN' || role === 'DIRECTOR' || role === 'ACCOUNTANT') {
    return res.json(await Payments.list(schoolId, year ? { where: 'academic_year = $2', params: [year] } : {}));
  }
  if (role === 'PARENT') {
    const nil = '00000000-0000-0000-0000-000000000000';
    return res.json(await Payments.list(schoolId, year
      ? { where: 'student_id = $2 AND academic_year = $3', params: [linkedStudentId || nil, year] }
      : { where: 'student_id = $2', params: [linkedStudentId || nil] }));
  }
  res.json([]);
}

/** Enregistre un paiement, émet le reçu, prévient le parent (message interne) et journalise — en une transaction. */
export async function createPayment(req, res) {
  const { schoolId } = req.user;
  const b = req.body;
  const payment = await withTransaction(async (db) => {
    const st = (await db.query('SELECT * FROM students WHERE id=$1 AND school_id=$2', [b.studentId, schoolId])).rows[0];
    if (!st) throw new HttpError(404, 'Élève introuvable.');
    const yr = b.academicYear.split('-')[0];
    const n = await nextCounter(db, schoolId, `receipt:${yr}`);
    const receiptNumber = `REC-${yr}-${String(n + 100).padStart(5, '0')}`;
    const p = await Payments.insert(schoolId, { ...b, receiptNumber, pdfGenerated: true }, db);

    const plan = (await db.query('SELECT * FROM fee_plans WHERE school_id=$1 AND academic_year=$2', [schoolId, b.academicYear])).rows[0];
    const total = plan ? planToApi(plan).totalAnnual : 0;
    const paid = (await db.query("SELECT COALESCE(sum(amount),0)::float AS s FROM payments WHERE school_id=$1 AND student_id=$2 AND academic_year=$3 AND status='PAYE'",
      [schoolId, st.id, b.academicYear])).rows[0].s;
    const remaining = Math.max(0, total - paid);

    const parent = (await db.query("SELECT id, name FROM users WHERE school_id=$1 AND role='PARENT' AND linked_student_id=$2 AND is_active LIMIT 1", [schoolId, st.id])).rows[0];
    const parentName = st.parent_name || parent?.name || "Parent d'élève";
    if (parent) {
      await db.query(
        `INSERT INTO messages (school_id, sender_id, sender_name, sender_role, recipient_id, recipient_name, recipient_role, student_id, subject, body, sent_at, is_draft, download_url)
         VALUES ($1,$2,'Secrétariat Financier','ACCOUNTANT',$3,$4,'PARENT',$5,$6,$7,now(),false,$8)`,
        [schoolId, req.user.id, parent.id, parent.name, st.id, `Confirmation de règlement - Reçu N° ${receiptNumber}`,
         `Chers parents de ${st.first_name} ${st.last_name},\n\nNous confirmons la bonne réception de votre paiement :\n• Montant versé : ${b.amount.toLocaleString('fr-FR')} TND\n• Date : ${p.paymentDate}\n• Mode de paiement : ${b.paymentMethod}\n• Tranche : ${b.tranche}\n• Nouveau solde restant dû : ${remaining.toLocaleString('fr-FR')} TND\n\nLe reçu officiel N° ${receiptNumber} est téléchargeable et imprimable dans votre espace famille.`,
         `#receipt-${receiptNumber}`]);
    }
    await notify(schoolId, { recipientName: parentName, recipientContact: `${st.parent_email || ''} / ${st.parent_phone || ''}`, type: 'PAIEMENT', channel: 'Messagerie Interne',
      summary: `Paiement ${b.amount} TND enregistré. Reçu ${receiptNumber} émis. Solde restant : ${remaining} TND.` }, db);
    await logAudit(req.user, 'NOTIFICATION_PAIEMENT', 'Payment', p.id,
      `Paiement ${b.amount} TND enregistré (${receiptNumber}) pour ${st.first_name} ${st.last_name}. Notification et reçu générés.`, db);
    return p;
  });
  res.status(201).json(payment);
}

export async function updatePayment(req, res) {
  const { receiptNumber, ...rest } = req.body; // le numéro de reçu est immuable
  const p = await Payments.update(req.user.schoolId, req.params.id, rest);
  if (!p) throw new HttpError(404, 'Paiement introuvable.');
  await logAudit(req.user, 'MODIFICATION', 'Payment', p.id, `Mise à jour du paiement ${p.receiptNumber}`);
  res.json(p);
}
export async function deletePayment(req, res) {
  const p = await Payments.get(req.user.schoolId, req.params.id);
  if (!p) throw new HttpError(404, 'Paiement introuvable.');
  await Payments.remove(req.user.schoolId, p.id);
  await logAudit(req.user, 'SUPPRESSION', 'Payment', p.id, `Suppression / Annulation du paiement ${p.receiptNumber}`);
  res.json({ message: 'Paiement supprimé.' });
}
