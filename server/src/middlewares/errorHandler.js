import { HttpError, mapPgError } from '../utils.js';
import { env } from '../config/env.js';

export const notFound = (req, _res, next) => next(new HttpError(404, `Route introuvable : ${req.method} ${req.originalUrl}`));

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, _req, res, _next) => {
  const mapped = err instanceof HttpError ? err : mapPgError(err) || err;
  if (mapped instanceof HttpError) {
    return res.status(mapped.status).json({ message: mapped.message, ...(mapped.details ? { details: mapped.details } : {}) });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'JSON invalide.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Requête trop volumineuse.' });
  console.error(err);
  res.status(500).json({ message: 'Erreur interne du serveur.', ...(env.isProd ? {} : { debug: err.message }) });
};
