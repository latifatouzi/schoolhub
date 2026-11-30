import crypto from 'node:crypto';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { signAccessToken } from '../middlewares/auth.js';

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

/** Émet un couple access (JWT court) + refresh (aléatoire, stocké haché, rotatif). */
export async function issueTokens(user, userAgent = '') {
  const refreshToken = crypto.randomBytes(48).toString('hex');
  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent)
     VALUES ($1,$2, now() + ($3 || ' days')::interval, $4)`,
    [user.id, sha256(refreshToken), String(env.refreshDays), userAgent.slice(0, 200)]
  );
  return { accessToken: signAccessToken(user), refreshToken };
}

/** Rotation : l'ancien refresh token est révoqué, un nouveau est émis. Renvoie l'user_id ou null. */
export async function consumeRefreshToken(token) {
  const { rows } = await query(
    `UPDATE refresh_tokens SET revoked_at = now()
      WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now() RETURNING user_id`,
    [sha256(token)]
  );
  return rows[0]?.user_id || null;
}

export const revokeRefreshToken = (token) =>
  query('UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [sha256(token)]);

export const revokeAllForUser = (userId) =>
  query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
