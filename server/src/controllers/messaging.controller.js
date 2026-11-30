import { query } from '../config/db.js';
import { Messages, Announcements, AuditLogs, Notifications } from '../models/index.js';
import { HttpError } from '../utils.js';
import { logAudit, notify } from '../services/audit.js';
import { visibleStudentIds } from '../services/scope.js';

// Règles RBAC (cahier des charges §10.1/10.2) : qui peut écrire à qui
const ALLOWED = {
  ADMIN: ['ADMIN', 'DIRECTOR', 'TEACHER', 'PARENT', 'STUDENT', 'ACCOUNTANT'],
  DIRECTOR: ['ADMIN', 'DIRECTOR', 'TEACHER', 'PARENT', 'STUDENT', 'ACCOUNTANT'],
  TEACHER: ['PARENT'], PARENT: ['TEACHER', 'ADMIN', 'DIRECTOR'], ACCOUNTANT: ['PARENT'], STUDENT: ['ADMIN', 'DIRECTOR']
};

export async function listMessages(req, res) {
  // Un utilisateur ne voit que ses messages : envoyés/brouillons, ou reçus non-brouillons.
  res.json(await Messages.list(req.user.schoolId, {
    where: '(sender_id = $2 OR (recipient_id = $2 AND is_draft = false))', params: [req.user.id] }));
}

export async function sendMessage(req, res) {
  const { schoolId } = req.user;
  const b = req.body;
  const rcpt = (await query('SELECT id, name, role FROM users WHERE id=$1 AND school_id=$2 AND is_active', [b.recipientId, schoolId])).rows[0];
  if (!rcpt || rcpt.id === req.user.id) throw new HttpError(404, 'Destinataire introuvable.');
  if (!ALLOWED[req.user.role]?.includes(rcpt.role)) {
    throw new HttpError(403, `Règles RBAC : le rôle ${req.user.role} n'est pas autorisé à initier un message direct vers ${rcpt.role}.`);
  }
  if (b.studentId) {
    const ids = await visibleStudentIds(req.user);
    if (ids !== null && !ids.includes(b.studentId)) throw new HttpError(403, "Cet élève n'appartient pas à votre périmètre.");
  }
  const msg = await Messages.insert(schoolId, {
    senderId: req.user.id, senderName: req.user.name, senderRole: req.user.role,
    recipientId: rcpt.id, recipientName: rcpt.name, recipientRole: rcpt.role,
    studentId: b.studentId || null, subject: b.subject, body: b.body, isDraft: b.isDraft,
    sentAt: b.isDraft ? null : new Date().toISOString(), attachments: b.attachments || []
  });
  if (!b.isDraft) {
    const email = (await query('SELECT email FROM users WHERE id=$1', [rcpt.id])).rows[0]?.email || '';
    await notify(schoolId, { recipientName: rcpt.name, recipientContact: email, type: 'MESSAGE', channel: 'Messagerie Interne', summary: `Nouveau message de ${req.user.name} : "${b.subject}"` });
    await logAudit(req.user, 'CREATION', 'Message', msg.id, `Message scellé et envoyé à ${rcpt.name} : "${b.subject}"`);
  }
  res.status(201).json(msg);
}

export async function deleteDraft(req, res) {
  const { rowCount } = await query('DELETE FROM messages WHERE id=$1 AND school_id=$2 AND sender_id=$3 AND is_draft=true', [req.params.id, req.user.schoolId, req.user.id]);
  if (!rowCount) throw new HttpError(404, 'Brouillon introuvable (les messages envoyés sont immuables).');
  await logAudit(req.user, 'SUPPRESSION', 'Message', req.params.id, 'Brouillon supprimé.');
  res.json({ message: 'Brouillon supprimé.' });
}

/** Accusé de lecture : le destinataire ouvre le message (sert au tableau de bord « communication »). */
export async function markRead(req, res) {
  const { rowCount } = await query('UPDATE messages SET read_at=COALESCE(read_at, now()) WHERE id=$1 AND school_id=$2 AND recipient_id=$3 AND is_draft=false',
    [req.params.id, req.user.schoolId, req.user.id]);
  if (!rowCount) throw new HttpError(404, 'Message introuvable.');
  res.json({ ok: true });
}

/** Masquage côté destinataire uniquement : la copie de l'expéditeur et la traçabilité sont conservées. */
export async function hideMessage(req, res) {
  const { rowCount } = await query('UPDATE messages SET hidden_by_recipient=true WHERE id=$1 AND school_id=$2 AND recipient_id=$3 AND is_draft=false', [req.params.id, req.user.schoolId, req.user.id]);
  if (!rowCount) throw new HttpError(404, 'Message introuvable.');
  res.json({ message: 'Message masqué.' });
}

export async function logAccess(req, res) {
  await logAudit(req.user, 'ACCES_HISTORIQUE', 'MessageConversation', 'conv', `Consultation de l'historique : ${req.body.info}`);
  res.json({ ok: true });
}

// ---------------- Annonces ----------------
const TARGET_BY_ROLE = { PARENT: 'PARENTS', TEACHER: 'TEACHERS', STUDENT: 'STUDENTS' };
export async function listAnnouncements(req, res) {
  if (req.user.role === 'ADMIN' || req.user.role === 'DIRECTOR') return res.json(await Announcements.list(req.user.schoolId));
  const target = TARGET_BY_ROLE[req.user.role];
  res.json(await Announcements.list(req.user.schoolId, { where: 'target_role = ANY($2::text[])', params: [target ? ['ALL', target] : ['ALL']] }));
}
export async function createAnnouncement(req, res) {
  const a = await Announcements.insert(req.user.schoolId, { ...req.body, authorName: req.user.name, isCorrective: false });
  await logAudit(req.user, 'CREATION', 'Announcement', a.id, `Publication annonce officielle : "${a.title}" (Cible : ${a.targetRole})`);
  res.status(201).json(a);
}
export async function correctAnnouncement(req, res) {
  const orig = await Announcements.get(req.user.schoolId, req.params.id);
  if (!orig) throw new HttpError(404, 'Annonce introuvable.');
  const a = await Announcements.insert(req.user.schoolId, {
    title: `[RECTIFICATIF] ${req.body.title}`, content: req.body.content, targetRole: orig.targetRole,
    authorName: req.user.name, isCorrective: true, correctedAnnouncementId: orig.id });
  await logAudit(req.user, 'CREATION', 'Announcement', a.id, `Publication d'une annonce corrective pour l'annonce ${orig.id}`);
  res.status(201).json(a);
}

// ---------------- Journaux ----------------
export async function listAudit(req, res) {
  const opts = req.user.role === 'ACCOUNTANT' ? { where: "(entity = 'Payment' OR action = 'NOTIFICATION_PAIEMENT')" } : {};
  res.json((await AuditLogs.list(req.user.schoolId, opts)).slice(0, 500));
}
export async function listNotifications(req, res) {
  const opts = req.user.role === 'ACCOUNTANT' ? { where: "type IN ('PAIEMENT','RELANCE')" } : {};
  res.json((await Notifications.list(req.user.schoolId, opts)).slice(0, 500));
}
