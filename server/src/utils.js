export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Erreurs PostgreSQL courantes -> messages HTTP lisibles. */
export function mapPgError(err) {
  if (!err || !err.code) return null;
  switch (err.code) {
    case '23505': return new HttpError(409, 'Cet enregistrement existe déjà (valeur en doublon).');
    case '23503': return new HttpError(409, "Opération refusée : des données liées existent ou la référence est invalide pour cet établissement.");
    case '23502': return new HttpError(400, `Champ obligatoire manquant (${err.column || 'inconnu'}).`);
    case '23514': return new HttpError(400, 'Une valeur ne respecte pas les contraintes autorisées.');
    case '22P02': return new HttpError(400, "Identifiant ou valeur au format invalide.");
    default: return null;
  }
}

export const academicYearOf = (req) => String(req.query.academicYear || '').trim() || null;
