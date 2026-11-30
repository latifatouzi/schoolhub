import { query } from '../config/db.js';

/** Journal d'audit — school_id et auteur proviennent de req.user (jamais du client). */
export async function logAudit(user, action, entity, entityId, details, db = { query }) {
  await db.query(
    `INSERT INTO audit_logs (school_id, user_id, user_name, user_role, action, entity, entity_id, details)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [user.schoolId || null, user.id, user.name, user.role, action, entity, entityId ? String(entityId) : null, details]
  );
}

export async function notify(schoolId, { recipientName, recipientContact = '', type, channel, summary, status = 'ENVOYE' }, db = { query }) {
  await db.query(
    `INSERT INTO notification_logs (school_id, recipient_name, recipient_contact, type, channel, status, summary)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [schoolId, recipientName, recipientContact, type, channel, status, summary]
  );
}

/** Compteur atomique par école (matricules, numéros de reçus). */
export async function nextCounter(db, schoolId, key) {
  const { rows } = await db.query(
    `INSERT INTO counters (school_id, key, value) VALUES ($1,$2,1)
     ON CONFLICT (school_id, key) DO UPDATE SET value = counters.value + 1 RETURNING value`,
    [schoolId, key]
  );
  return rows[0].value;
}
