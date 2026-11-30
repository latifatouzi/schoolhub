import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import compression from 'compression';
import jwt from 'jsonwebtoken';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import routes from './routes/index.js';
import { notFound, errorHandler } from './middlewares/errorHandler.js';

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false })); // CSP désactivée : l'interface React est servie par la même origine en production
app.use(compression()); // réponses JSON compressées (gzip) : moins de bande passante quand n utilisateurs se connectent
// En développement, toute origine http://localhost:<port> est acceptée (Vite peut tourner sur 3000 ou 5173).
const devLocal = (o) => !env.isProd && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
app.use(cors({
  origin: (origin, cb) => (!origin || env.clientUrls.includes(origin) || devLocal(origin) ? cb(null, true) : cb(new Error('Origine non autorisée par CORS'))),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '1mb' }));
// Limitation de débit PAR UTILISATEUR connecté (et non par IP) : dans une école, des dizaines d'élèves et d'enseignants
// partagent souvent la même adresse IP publique (Wi-Fi, salle informatique) et ne doivent pas se bloquer entre eux.
app.use('/api', rateLimit({
  windowMs: 60 * 1000, limit: Number(process.env.RATE_LIMIT_PER_MIN) || 600, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => {
    const h = req.headers.authorization || '';
    const sub = h.startsWith('Bearer ') ? jwt.decode(h.slice(7))?.sub : null; // simple clé de comptage ; la vérification du jeton se fait dans authenticate
    return sub ? `user:${sub}` : `ip:${req.ip}`;
  }
}));
app.use('/api', routes);

// Déploiement en un seul service : si l'interface a été compilée (client/dist), le serveur la sert aussi.
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(dist, 'index.html')));
}
app.use(notFound);
app.use(errorHandler);

export default app;
