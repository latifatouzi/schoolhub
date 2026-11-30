import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { pool } from '../config/db.js';

const dir = dirname(fileURLToPath(import.meta.url));
const drop = process.argv.includes('--drop');

const TABLES = ['school_events', 'evaluations', 'notification_logs', 'audit_logs', 'announcements', 'messages', 'homework_submissions', 'homeworks', 'payments',
  'fee_plans', 'absences', 'grades', 'schedule_slots', 'enrollments', 'teacher_classes', 'teacher_subjects', 'refresh_tokens',
  'counters', 'users', 'students', 'rooms', 'subjects', 'classes', 'schools'];

try {
  const { rows } = await pool.query('SHOW server_version_num');
  const major = Math.floor(Number(rows[0].server_version_num) / 10000);
  if (major < 15) throw new Error(`PostgreSQL 15 minimum requis (version détectée : ${major}).`);
  if (drop) {
    console.log('Suppression des tables existantes…');
    await pool.query(`DROP TABLE IF EXISTS ${TABLES.join(', ')} CASCADE`);
  }
  await pool.query(readFileSync(join(dir, 'schema.sql'), 'utf8'));
  console.log('✔ Schéma PostgreSQL appliqué.');
} catch (err) {
  console.error('✘ Initialisation impossible :', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
