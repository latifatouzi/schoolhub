-- =====================================================================
--  School Management SaaS — schéma PostgreSQL multi-tenant
--  Isolation : toute table métier porte school_id, et les clés étrangères
--  entre tables métier sont COMPOSITES (id, school_id) : PostgreSQL refuse
--  donc physiquement de relier deux enregistrements de deux écoles.
--  Le script est idempotent (relançable sans perte de données).
-- =====================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------- Établissements ------------------------------------------
CREATE TABLE IF NOT EXISTS schools (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT NOT NULL,
  address          TEXT NOT NULL,
  email            TEXT NOT NULL,
  phone            TEXT NOT NULL,
  manager_name     TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'PENDING'
                   CHECK (status IN ('PENDING','APPROVED','REJECTED','SUSPENDED')),
  rejection_reason TEXT,
  approved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS schools_email_uq ON schools (lower(email));

-- ---------- Utilisateurs (tous rôles) --------------------------------
-- SUPER_ADMIN : school_id NULL. Tous les autres rôles : school_id obligatoire.
CREATE TABLE IF NOT EXISTS users (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id         UUID REFERENCES schools(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  email             TEXT NOT NULL,
  password_hash     TEXT NOT NULL,
  role              TEXT NOT NULL
                    CHECK (role IN ('SUPER_ADMIN','ADMIN','DIRECTOR','TEACHER','PARENT','STUDENT','ACCOUNTANT')),
  phone             TEXT,
  avatar            TEXT,
  linked_student_id UUID,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at     TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_tenant_chk CHECK (
    (role = 'SUPER_ADMIN' AND school_id IS NULL) OR (role <> 'SUPER_ADMIN' AND school_id IS NOT NULL)
  ),
  CONSTRAINT users_id_school_uq UNIQUE (id, school_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_uq ON users (lower(email));
CREATE INDEX IF NOT EXISTS users_school_role_idx ON users (school_id, role);

-- ---------- Sessions (refresh tokens, stockés hachés) ----------------
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_agent  TEXT
);
CREATE INDEX IF NOT EXISTS refresh_tokens_user_idx ON refresh_tokens (user_id);

-- ---------- Compteurs atomiques par école (matricules, reçus) --------
CREATE TABLE IF NOT EXISTS counters (
  school_id UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  key       TEXT NOT NULL,
  value     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (school_id, key)
);

-- ---------- Structure pédagogique ------------------------------------
CREATE TABLE IF NOT EXISTS classes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id       UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  level           TEXT NOT NULL,
  section         TEXT NOT NULL DEFAULT 'A',
  max_capacity    INTEGER NOT NULL DEFAULT 25 CHECK (max_capacity > 0),
  academic_year   TEXT NOT NULL,
  main_teacher_id UUID,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT classes_id_school_uq UNIQUE (id, school_id),
  CONSTRAINT classes_teacher_fk FOREIGN KEY (main_teacher_id, school_id)
    REFERENCES users (id, school_id) ON DELETE SET NULL (main_teacher_id)
);
CREATE INDEX IF NOT EXISTS classes_school_idx ON classes (school_id, academic_year);

CREATE TABLE IF NOT EXISTS subjects (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id   UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  coefficient NUMERIC(4,2) NOT NULL DEFAULT 1 CHECK (coefficient > 0),
  level       TEXT NOT NULL DEFAULT 'Tous',
  color       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT subjects_id_school_uq UNIQUE (id, school_id)
);

CREATE TABLE IF NOT EXISTS rooms (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id    UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  capacity     INTEGER NOT NULL DEFAULT 25 CHECK (capacity > 0),
  type         TEXT NOT NULL DEFAULT 'Classe',
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT rooms_id_school_uq UNIQUE (id, school_id)
);

-- Affectations enseignant ↔ matières / classes
CREATE TABLE IF NOT EXISTS teacher_subjects (
  school_id  UUID NOT NULL,
  teacher_id UUID NOT NULL,
  subject_id UUID NOT NULL,
  PRIMARY KEY (teacher_id, subject_id),
  FOREIGN KEY (teacher_id, school_id) REFERENCES users (id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects (id, school_id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS teacher_classes (
  school_id  UUID NOT NULL,
  teacher_id UUID NOT NULL,
  class_id   UUID NOT NULL,
  PRIMARY KEY (teacher_id, class_id),
  FOREIGN KEY (teacher_id, school_id) REFERENCES users (id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (class_id, school_id)   REFERENCES classes (id, school_id) ON DELETE CASCADE
);

-- ---------- Élèves & inscriptions ------------------------------------
CREATE TABLE IF NOT EXISTS students (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id         UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  matricule         TEXT NOT NULL,
  first_name        TEXT NOT NULL,
  last_name         TEXT NOT NULL,
  birth_date        DATE,
  gender            TEXT NOT NULL DEFAULT 'M' CHECK (gender IN ('M','F')),
  photo_url         TEXT,
  academic_year     TEXT NOT NULL,
  class_id          UUID,
  parent_name       TEXT,
  parent_email      TEXT,
  parent_phone      TEXT,
  address           TEXT,
  medical_notes     TEXT,
  registration_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status            TEXT NOT NULL DEFAULT 'ACTIF' CHECK (status IN ('ACTIF','PRE_INSCRIPTION','RADIE')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT students_id_school_uq UNIQUE (id, school_id),
  CONSTRAINT students_matricule_uq UNIQUE (school_id, matricule),
  CONSTRAINT students_class_fk FOREIGN KEY (class_id, school_id)
    REFERENCES classes (id, school_id) ON DELETE SET NULL (class_id)
);
CREATE INDEX IF NOT EXISTS students_school_class_idx ON students (school_id, class_id);

-- users.linked_student_id (parent / élève) — FK composite ajoutée après students
DO $$ BEGIN
  ALTER TABLE users ADD CONSTRAINT users_student_fk FOREIGN KEY (linked_student_id, school_id)
    REFERENCES students (id, school_id) ON DELETE SET NULL (linked_student_id);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS enrollments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id     UUID NOT NULL,
  student_id    UUID NOT NULL,
  class_id      UUID,
  academic_year TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'ACTIF' CHECK (status IN ('ACTIF','PRE_INSCRIPTION','RADIE')),
  enrolled_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, academic_year),
  FOREIGN KEY (student_id, school_id) REFERENCES students (id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (class_id, school_id)   REFERENCES classes (id, school_id) ON DELETE SET NULL (class_id)
);

-- ---------- Emploi du temps ------------------------------------------
CREATE TABLE IF NOT EXISTS schedule_slots (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id     UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year TEXT NOT NULL,
  class_id      UUID NOT NULL,
  subject_id    UUID NOT NULL,
  teacher_id    UUID NOT NULL,
  room_id       UUID NOT NULL,
  day_of_week   TEXT NOT NULL CHECK (day_of_week IN ('Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi')),
  start_time    TEXT NOT NULL CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time      TEXT NOT NULL CHECK (end_time   ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (start_time < end_time),
  FOREIGN KEY (class_id, school_id)   REFERENCES classes  (id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects (id, school_id) ON DELETE RESTRICT,
  FOREIGN KEY (teacher_id, school_id) REFERENCES users    (id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (room_id, school_id)    REFERENCES rooms    (id, school_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS schedule_school_day_idx ON schedule_slots (school_id, academic_year, day_of_week);

-- ---------- Notes ------------------------------------------------------
CREATE TABLE IF NOT EXISTS grades (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id     UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id    UUID NOT NULL,
  subject_id    UUID NOT NULL,
  class_id      UUID,
  term          TEXT NOT NULL CHECK (term IN ('Trimestre 1','Trimestre 2','Trimestre 3')),
  academic_year TEXT NOT NULL,
  exam_type     TEXT NOT NULL CHECK (exam_type IN ('Contrôle Continu','Examen Trimestriel')),
  score         NUMERIC(5,2) NOT NULL CHECK (score >= 0 AND score <= 20),
  coefficient   NUMERIC(4,2) NOT NULL DEFAULT 1 CHECK (coefficient > 0),
  grade_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  comment       TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (student_id, school_id) REFERENCES students (id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects (id, school_id) ON DELETE RESTRICT,
  FOREIGN KEY (class_id, school_id)   REFERENCES classes  (id, school_id) ON DELETE SET NULL (class_id)
);
CREATE INDEX IF NOT EXISTS grades_student_idx ON grades (school_id, student_id, academic_year, term);

-- ---------- Absences ---------------------------------------------------
CREATE TABLE IF NOT EXISTS absences (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id                UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id               UUID NOT NULL,
  absence_date             DATE NOT NULL,
  duration_hours           NUMERIC(4,1) NOT NULL CHECK (duration_hours > 0),
  academic_year            TEXT NOT NULL,
  is_justified             BOOLEAN NOT NULL DEFAULT FALSE,
  justification_reason     TEXT,
  justified_by_parent_date TIMESTAMPTZ,
  status                   TEXT NOT NULL DEFAULT 'NON_JUSTIFIEE'
                           CHECK (status IN ('NON_JUSTIFIEE','EN_ATTENTE_VALIDATION','JUSTIFIEE')),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (student_id, school_id) REFERENCES students (id, school_id) ON DELETE CASCADE
);

-- ---------- Finances ---------------------------------------------------
CREATE TABLE IF NOT EXISTS fee_plans (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id        UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  academic_year    TEXT NOT NULL,
  registration_fee NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (registration_fee >= 0),
  term1_fee        NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (term1_fee >= 0),
  term2_fee        NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (term2_fee >= 0),
  term3_fee        NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (term3_fee >= 0),
  UNIQUE (school_id, academic_year)
);

CREATE TABLE IF NOT EXISTS payments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id      UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  receipt_number TEXT NOT NULL,
  student_id     UUID NOT NULL,
  academic_year  TEXT NOT NULL,
  amount         NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  payment_date   DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Espèces','Virement bancaire','Chèque','Mobile Money')),
  tranche        TEXT NOT NULL CHECK (tranche IN ('Frais Inscription','Trimestre 1','Trimestre 2','Trimestre 3','Autre')),
  status         TEXT NOT NULL DEFAULT 'PAYE' CHECK (status IN ('PAYE','ANNULE')),
  notes          TEXT,
  pdf_generated  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (school_id, receipt_number),
  FOREIGN KEY (student_id, school_id) REFERENCES students (id, school_id) ON DELETE CASCADE
);

-- ---------- Devoirs ----------------------------------------------------
CREATE TABLE IF NOT EXISTS homeworks (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id             UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title                 TEXT NOT NULL,
  description           TEXT NOT NULL DEFAULT '',
  subject_id            UUID NOT NULL,
  class_id              UUID NOT NULL,
  teacher_id            UUID NOT NULL,
  due_date              DATE NOT NULL,
  academic_year         TEXT NOT NULL,
  attachments           TEXT[] NOT NULL DEFAULT '{}',
  correction_file       TEXT,
  correction_published  BOOLEAN NOT NULL DEFAULT FALSE,
  max_score             NUMERIC(5,2) NOT NULL DEFAULT 20 CHECK (max_score > 0),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT homeworks_id_school_uq UNIQUE (id, school_id),
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects (id, school_id) ON DELETE RESTRICT,
  FOREIGN KEY (class_id, school_id)   REFERENCES classes  (id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (teacher_id, school_id) REFERENCES users    (id, school_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS homework_submissions (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id                UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  homework_id              UUID NOT NULL,
  student_id               UUID NOT NULL,
  submitted_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  content                  TEXT NOT NULL DEFAULT '',
  file_name                TEXT,
  score                    NUMERIC(5,2),
  teacher_feedback         TEXT,
  graded_at                TIMESTAMPTZ,
  is_late                  BOOLEAN NOT NULL DEFAULT FALSE,
  parent_acknowledged      BOOLEAN NOT NULL DEFAULT FALSE,
  parent_acknowledged_at   TIMESTAMPTZ,
  UNIQUE (homework_id, student_id),
  FOREIGN KEY (homework_id, school_id) REFERENCES homeworks (id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id, school_id)  REFERENCES students  (id, school_id) ON DELETE CASCADE
);

-- ---------- Messagerie & annonces --------------------------------------
CREATE TABLE IF NOT EXISTS messages (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id           UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  sender_id           UUID NOT NULL,
  sender_name         TEXT NOT NULL,
  sender_role         TEXT NOT NULL,
  recipient_id        UUID NOT NULL,
  recipient_name      TEXT NOT NULL,
  recipient_role      TEXT NOT NULL,
  student_id          UUID,
  subject             TEXT NOT NULL,
  body                TEXT NOT NULL,
  sent_at             TIMESTAMPTZ,
  is_draft            BOOLEAN NOT NULL DEFAULT FALSE,
  hidden_by_recipient BOOLEAN NOT NULL DEFAULT FALSE,
  download_url        TEXT,
  attachments         TEXT[] NOT NULL DEFAULT '{}',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (sender_id, school_id)    REFERENCES users (id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (recipient_id, school_id) REFERENCES users (id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (student_id, school_id)   REFERENCES students (id, school_id) ON DELETE SET NULL (student_id)
);
CREATE INDEX IF NOT EXISTS messages_school_idx ON messages (school_id, sender_id, recipient_id);

CREATE TABLE IF NOT EXISTS announcements (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id                 UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title                     TEXT NOT NULL,
  content                   TEXT NOT NULL,
  target_role               TEXT NOT NULL DEFAULT 'ALL' CHECK (target_role IN ('ALL','PARENTS','TEACHERS','STUDENTS')),
  published_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  author_name               TEXT NOT NULL,
  is_corrective             BOOLEAN NOT NULL DEFAULT FALSE,
  corrected_announcement_id UUID
);

-- ---------- Journaux ---------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id  UUID REFERENCES schools(id) ON DELETE CASCADE,  -- NULL = événement plateforme
  user_id    UUID,
  user_name  TEXT NOT NULL,
  user_role  TEXT NOT NULL,
  action     TEXT NOT NULL,
  entity     TEXT NOT NULL,
  entity_id  TEXT,
  details    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_school_idx ON audit_logs (school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id         UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  recipient_name    TEXT NOT NULL,
  recipient_contact TEXT,
  type              TEXT NOT NULL CHECK (type IN ('PAIEMENT','DEVOIR','NOTE','MESSAGE','RELANCE','EVALUATION','EVENEMENT')),
  channel           TEXT NOT NULL CHECK (channel IN ('Messagerie Interne','Email / SMS','Push PWA')),
  status            TEXT NOT NULL DEFAULT 'ENVOYE' CHECK (status IN ('ENVOYE','ECHEC')),
  summary           TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notif_school_idx ON notification_logs (school_id, created_at DESC);

-- =====================================================================
--  Évolutions v3 : rôle Directeur, contrôles & examens programmés,
--  calendrier scolaire, accusé de lecture, index de montée en charge.
--  Blocs idempotents : s'appliquent aussi à une base déjà initialisée.
-- =====================================================================
DO $$ BEGIN
  ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
  ALTER TABLE users ADD CONSTRAINT users_role_check
    CHECK (role IN ('SUPER_ADMIN','ADMIN','DIRECTOR','TEACHER','PARENT','STUDENT','ACCOUNTANT'));
  ALTER TABLE notification_logs DROP CONSTRAINT IF EXISTS notification_logs_type_check;
  ALTER TABLE notification_logs ADD CONSTRAINT notification_logs_type_check
    CHECK (type IN ('PAIEMENT','DEVOIR','NOTE','MESSAGE','RELANCE','EVALUATION','EVENEMENT'));
END $$;

ALTER TABLE messages ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;

-- ---------- Contrôles, devoirs surveillés, examens, oraux ----------------
CREATE TABLE IF NOT EXISTS evaluations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id        UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  eval_type        TEXT NOT NULL CHECK (eval_type IN ('CONTROLE','DEVOIR_SURVEILLE','EXAMEN','ORAL','ORAL_SYNTHESE')),
  class_id         UUID NOT NULL,
  subject_id       UUID NOT NULL,
  teacher_id       UUID,
  room_id          UUID,
  eval_date        DATE NOT NULL,
  start_time       TEXT CHECK (start_time IS NULL OR start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes > 0 AND duration_minutes <= 600),
  term             TEXT NOT NULL CHECK (term IN ('Trimestre 1','Trimestre 2','Trimestre 3')),
  academic_year    TEXT NOT NULL,
  description      TEXT NOT NULL DEFAULT '',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (class_id, school_id)   REFERENCES classes  (id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (subject_id, school_id) REFERENCES subjects (id, school_id) ON DELETE RESTRICT,
  FOREIGN KEY (teacher_id, school_id) REFERENCES users    (id, school_id) ON DELETE SET NULL (teacher_id),
  FOREIGN KEY (room_id, school_id)    REFERENCES rooms    (id, school_id) ON DELETE SET NULL (room_id)
);
CREATE INDEX IF NOT EXISTS evaluations_school_date_idx ON evaluations (school_id, eval_date);
CREATE INDEX IF NOT EXISTS evaluations_class_idx ON evaluations (school_id, class_id);

-- ---------- Calendrier scolaire : vacances, jours fériés, réunions… -------
CREATE TABLE IF NOT EXISTS school_events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id     UUID NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  event_type    TEXT NOT NULL DEFAULT 'EVENEMENT' CHECK (event_type IN ('VACANCES','FERIE','REUNION','SORTIE','EVENEMENT')),
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  class_id      UUID,
  academic_year TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  FOREIGN KEY (class_id, school_id) REFERENCES classes (id, school_id) ON DELETE SET NULL (class_id)
);
CREATE INDEX IF NOT EXISTS school_events_date_idx ON school_events (school_id, start_date);

-- ---------- Index pour n utilisateurs simultanés --------------------------
CREATE INDEX IF NOT EXISTS absences_school_student_idx ON absences (school_id, student_id, absence_date);
CREATE INDEX IF NOT EXISTS payments_school_student_idx ON payments (school_id, student_id, academic_year);
CREATE INDEX IF NOT EXISTS homeworks_school_class_idx ON homeworks (school_id, class_id, due_date);
CREATE INDEX IF NOT EXISTS submissions_school_hw_idx ON homework_submissions (school_id, homework_id);
CREATE INDEX IF NOT EXISTS messages_recipient_idx ON messages (school_id, recipient_id, read_at);
CREATE INDEX IF NOT EXISTS enrollments_school_year_idx ON enrollments (school_id, academic_year);
CREATE INDEX IF NOT EXISTS users_linked_student_idx ON users (school_id, linked_student_id);
