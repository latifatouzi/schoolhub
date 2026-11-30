import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { HttpError, asyncHandler } from '../utils.js';

export const signAccessToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

/**
 * Authentifie la requête et construit req.user À PARTIR DE LA BASE (jamais du corps de requête) :
 *  - school_id provient exclusivement de la table users ;
 *  - un compte ou une école désactivés/suspendus sont refusés immédiatement.
 */
export const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new HttpError(401, 'Authentification requise.');

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new HttpError(401, 'Session expirée ou jeton invalide.');
  }

  const { rows } = await query(
    `SELECT u.id, u.school_id, u.name, u.email, u.role, u.phone, u.avatar, u.linked_student_id, u.is_active,
            s.status AS school_status, s.name AS school_name
       FROM users u LEFT JOIN schools s ON s.id = u.school_id
      WHERE u.id = $1`,
    [payload.sub]
  );
  const u = rows[0];
  if (!u || !u.is_active) throw new HttpError(401, 'Compte introuvable ou désactivé.');
  if (u.role !== 'SUPER_ADMIN' && u.school_status !== 'APPROVED') {
    throw new HttpError(403, "L'établissement n'est pas actif (en attente d'approbation ou suspendu).", { code: 'SCHOOL_INACTIVE', schoolStatus: u.school_status });
  }
  req.user = {
    id: u.id, schoolId: u.school_id, name: u.name, email: u.email, role: u.role,
    phone: u.phone, avatar: u.avatar, linkedStudentId: u.linked_student_id, schoolName: u.school_name
  };
  next();
});

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new HttpError(403, "Vous n'avez pas les droits nécessaires pour cette action."));
  }
  next();
};

/** Garantit que la requête s'exécute dans le contexte d'une école (tout rôle sauf SUPER_ADMIN). */
export const requireTenant = (req, _res, next) => {
  if (!req.user?.schoolId) return next(new HttpError(403, 'Cette ressource est réservée aux utilisateurs d’un établissement.'));
  next();
};
