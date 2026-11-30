import { query } from '../config/db.js';

const iso = (v) => (v instanceof Date ? v.toISOString() : v);

/**
 * Fabrique un modèle multi-tenant.
 * fields : { champApi: 'colonne_sql' }  (liste blanche : tout autre champ envoyé est ignoré,
 *          en particulier id et schoolId, qui ne sont JAMAIS lus depuis le client).
 * Toutes les requêtes contiennent « school_id = $n » ; l'identifiant d'école vient de req.user.
 */
export function defineModel(table, fields, { order = 'created_at DESC', keepEmpty = [] } = {}) {
  // '' -> NULL pour les identifiants / dates optionnels ; mais les textes libres NOT NULL DEFAULT '' (ex. description) gardent ''
  const keep = new Set(keepEmpty);
  const entries = Object.entries(fields);
  const toApi = (row) => {
    if (!row) return null;
    const out = { id: row.id };
    for (const [api, col] of entries) out[api] = iso(row[col]);
    return out;
  };
  const pick = (data) => {
    const cols = [];
    const vals = [];
    for (const [api, col] of entries) {
      if (data[api] !== undefined) { cols.push(col); vals.push(data[api] === '' && !keep.has(col) ? null : data[api]); }
    }
    return { cols, vals };
  };

  return {
    table, fields, toApi,
    async list(schoolId, { where = '', params = [], db = { query } } = {}) {
      const { rows } = await db.query(
        `SELECT * FROM ${table} WHERE school_id = $1 ${where ? 'AND ' + where : ''} ORDER BY ${order}`,
        [schoolId, ...params]
      );
      return rows.map(toApi);
    },
    async get(schoolId, id, db = { query }) {
      const { rows } = await db.query(`SELECT * FROM ${table} WHERE id = $1 AND school_id = $2`, [id, schoolId]);
      return toApi(rows[0]);
    },
    async insert(schoolId, data, db = { query }) {
      const { cols, vals } = pick(data);
      const all = ['school_id', ...cols];
      const ph = all.map((_, i) => `$${i + 1}`).join(',');
      const { rows } = await db.query(`INSERT INTO ${table} (${all.join(',')}) VALUES (${ph}) RETURNING *`, [schoolId, ...vals]);
      return toApi(rows[0]);
    },
    async update(schoolId, id, data, db = { query }) {
      const { cols, vals } = pick(data);
      if (!cols.length) return this.get(schoolId, id, db);
      const set = cols.map((c, i) => `${c} = $${i + 3}`).join(', ');
      const { rows } = await db.query(`UPDATE ${table} SET ${set} WHERE id = $1 AND school_id = $2 RETURNING *`, [id, schoolId, ...vals]);
      return toApi(rows[0]);
    },
    async remove(schoolId, id, db = { query }) {
      const { rowCount } = await db.query(`DELETE FROM ${table} WHERE id = $1 AND school_id = $2`, [id, schoolId]);
      return rowCount > 0;
    }
  };
}
