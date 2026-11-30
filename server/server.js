import app from './src/app.js';
import { env } from './src/config/env.js';
import { pool } from './src/config/db.js';

const server = app.listen(env.port, () => {
  console.log(`API School Management démarrée sur http://localhost:${env.port}`);
});

pool.query('SELECT 1').then(
  () => console.log('Connexion PostgreSQL OK'),
  (err) => console.error('⚠️  PostgreSQL injoignable :', err.message, '\n   Vérifiez DATABASE_URL puis lancez `npm run db:init`.')
);

const shutdown = () => server.close(() => pool.end().then(() => process.exit(0)));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
