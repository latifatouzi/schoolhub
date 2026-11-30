import pg from 'pg';
import { env } from './env.js';

// NUMERIC -> nombre JS (montants, notes, coefficients) ; DATE reste une chaîne YYYY-MM-DD
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  ssl: env.dbSsl ? { rejectUnauthorized: false } : undefined,
  max: Number(process.env.DB_POOL_MAX) || 10, // connexions simultanées vers PostgreSQL (voir docs/MONTEE_EN_CHARGE.md)
  idleTimeoutMillis: 30000
});

export const query = (text, params) => pool.query(text, params);

/** Exécute fn(client) dans une transaction ; rollback automatique en cas d'erreur. */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
