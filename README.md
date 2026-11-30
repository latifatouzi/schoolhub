# SchoolHub — Plateforme de gestion scolaire multi-écoles (SaaS)

Transformation de l'application mono-école **« École Abou El Kacem Chebbi »** en plateforme multi-établissements :
React + Vite + Tailwind (client) ⇄ API REST Express/JWT (serveur) ⇄ PostgreSQL.

**Nouveautés v3** : contrôles / devoirs surveillés / examens / oraux programmés avec dates et heures, **calendrier scolaire** regroupant toutes les
échéances, rôle **Directeur**, module **Business Intelligence** (10 tableaux de bord), thème violet, montée en charge (voir `docs/MONTEE_EN_CHARGE.md`).

Toutes les fonctionnalités d'origine sont conservées (élèves, classes/matières/salles, emploi du temps avec détection de conflits,
notes & bulletins, absences & justificatifs, finances & reçus, devoirs, messagerie RBAC, annonces, journal d'audit) ; les données de démo de
l'école d'origine sont migrées dans PostgreSQL.

## Prérequis

| Outil | Version |
|---|---|
| Node.js | 18 ou plus (testé avec 22) |
| PostgreSQL | **15 ou plus** (clés étrangères composites `ON DELETE SET NULL (colonne)`) |

## Installation et lancement (deux terminaux indépendants)

### 0. Base de données (une seule fois)
```bash
createdb school_management            # ou : psql -U postgres -c "CREATE DATABASE school_management;"
```

### Terminal 1 — Backend → http://localhost:5000
```bash
cd server
cp .env.example .env                  # puis adaptez DATABASE_URL et générez un JWT_SECRET
npm install
npm run db:init                       # crée les tables (idempotent)
npm run db:seed                       # Super Admin + écoles de démonstration
npm run dev
```

### Terminal 2 — Frontend → http://localhost:3000
```bash
cd client
cp .env.example .env                  # VITE_API_URL=http://localhost:5000/api
npm install
npm run dev
```

> ⚠️ Les **deux** terminaux sont nécessaires : `npm run dev` dans `client` seul affiche `ECONNREFUSED`, car l'API (port 5000) n'est pas démarrée.

### Variante : un seul terminal (interface compilée servie par l'API)
```bash
npm run build          # à la racine : installe et compile l'interface
npm run start:demo     # schéma + données de démo + API → http://localhost:5000
```

Le frontend ne contient aucune logique d'accès aux données : il parle uniquement au backend via Axios (`client/src/services/api.ts`).

Générer un secret JWT : `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

## Identifiants de test

Mot de passe de tous les comptes de démonstration d'école : **`Demo#2026`** (comptes fictifs, mots de passe temporaires).

| École | Rôle | Email |
|---|---|---|
| Plateforme | **Super Admin** | `superadmin@platform.tn` — mot de passe `SuperAdmin#2026` |
| Abou El Kacem Chebbi | Administrateur | `direction@ecole-chebbi.tn` |
| | Directeur | `directeur@ecole-chebbi.tn` |
| | Enseignant | `youssef.mansour@ecole-chebbi.tn` (aussi `leila.gharbi@ecole-chebbi.tn`) |
| | Comptable | `compta@ecole-chebbi.tn` |
| | Parent (de Rayan) | `samira.bensalem@gmail.com` |
| | Élève (Rayan) | `rayan.bensalem@eleve-chebbi.tn` |
| Ibn Khaldoun | Administrateur | `direction@ibn-khaldoun.tn` |
| | Directeur | `directeur@ibn-khaldoun.tn` |
| | Enseignant | `sami.jlassi@ibn-khaldoun.tn` |
| | Comptable | `compta@ibn-khaldoun.tn` |
| | Parent (de Yassine) | `mourad.khelifi@gmail.com` |
| | Élève (Yassine) | `yassine.khelifi@eleve-ibnkhaldoun.tn` |
| Les Oliviers (en attente) | Administrateur | `contact@oliviers.tn` *(connexion refusée tant que l'école n'est pas approuvée)* |

Les autres comptes générés (autres enseignants, parents) utilisent aussi `Demo#2026` ; ils sont visibles dans « Comptes & Accès ».
Les données de démonstration suivent l'**année scolaire en cours** (ex. 2026-2027), avec un historique sur les deux années précédentes pour les tableaux BI.

## Parcours à essayer
0. **Nouveaux modules** : en Enseignant, *Contrôles & Examens* → programmer un devoir surveillé ; en Élève ou Parent, il apparaît dans le
   *Calendrier scolaire* ; en Directeur, *Aide à la décision (BI)* → les 10 tableaux de bord.
1. **Inscription d'une école** : `/register` → statut *Pending* → la connexion est refusée avec un message explicite.
2. Connectez-vous en **Super Admin** → *Établissements* → **Approuver** (ou refuser avec motif) → l'école peut se connecter.
3. *Désactiver* l'école : ses utilisateurs sont déconnectés à la prochaine requête (le jeton n'est plus accepté).
4. En **Admin d'école** : *Comptes & Accès* (créer enseignants, parents, élèves, comptables, affecter classes/matières), *Mon établissement*.
5. Connectez-vous avec l'admin **Ibn Khaldoun** : aucune donnée de l'école Chebbi n'est visible.

## Architecture

```
school-management/
├── client/                      React 19 + Vite + Tailwind 4 + React Router + Axios
│   └── src/
│       ├── components/          Modules métier d'origine (Élèves, Notes, Finances, …) + ui/ (Modal, Toast, Pagination, Field)
│       ├── context/             AuthContext (session) · AppContext (données école, via API)
│       ├── layouts/             SchoolLayout (espace école) · SuperAdminLayout
│       ├── pages/               auth/ · superadmin/ · school/
│       ├── routes/              AppRoutes · ProtectedRoute (garde par rôle)
│       └── services/            api.ts (Axios + refresh token) · auth / platform services
├── server/
│   ├── server.js
│   └── src/
│       ├── app.js               helmet, CORS, rate-limit, JSON
│       ├── config/              env.js · db.js (pool pg, transactions) · roles.js
│       ├── models/              base.js (modèle multi-tenant générique) · index.js
│       ├── controllers/         auth, superadmin, school, users, academics, students, schedule, records, finance, homework, messaging
│       ├── routes/index.js      toutes les routes + garde de rôle par endpoint
│       ├── middlewares/         auth (JWT + contexte école), validate (Zod), schemas, errorHandler
│       ├── services/            audit, scope (périmètre par rôle), schedule (conflits), tokens (refresh)
│       └── db/                  schema.sql · init.js · seed.js · demo-data.json
├── docs/DATABASE.md             schéma de base de données
└── README.md
```

### Rôles
`SUPER_ADMIN` (plateforme) · `ADMIN` (administrateur d'école : tout, y compris comptes et paramètres) · `DIRECTOR` (directeur : pilotage
pédagogique, calendrier, BI ; ni comptes, ni paramètres, ni encaissements) · `TEACHER` · `STUDENT` · `PARENT` · `ACCOUNTANT`.

### Tests
`npm run test:smoke` (dossier `server`, API démarrée, après `npm run db:reset`) : **89 vérifications**, dont l'isolation entre écoles,
les droits de chaque rôle, les contrôles programmés, le calendrier et les 10 tableaux BI.

### Isolation des écoles (défense en profondeur)
1. **Jamais de `school_id` côté client** : il est lu dans la table `users` à chaque requête (`middlewares/auth.js`). Un `schoolId` envoyé
   dans un corps de requête est ignoré (liste blanche de champs dans `models/base.js`).
2. **Toutes les requêtes SQL** contiennent `school_id = $n`.
3. **PostgreSQL lui-même** : les clés étrangères entre tables métier sont composites `(id, school_id)` — il est impossible de relier un élève
   de l'école A à une classe de l'école B, même en cas de bug applicatif.
4. **Périmètre par rôle** (`services/scope.js`) : un parent/élève ne reçoit que les données de l'élève lié ; un enseignant que ses classes.
5. Un compte ou une école désactivée est refusé **immédiatement** (vérification en base, pas seulement dans le jeton).

### Sécurité
- Mots de passe hachés avec **bcrypt** (paquet `bcryptjs`, implémentation pure JS du même algorithme, sans compilation native), 12 tours.
- JWT d'accès courts (15 min) + **refresh tokens** aléatoires, stockés hachés (SHA-256), à rotation, révoqués à la déconnexion,
  au changement/réinitialisation de mot de passe et à la désactivation du compte.
- Validation **Zod** côté serveur sur toutes les entrées, validation de formulaire côté client.
- `helmet`, CORS restreint à `CLIENT_URL`, limitation de débit (connexion/inscription : 30 requêtes / 15 min / IP).
- Erreurs SQL converties en messages HTTP sûrs (pas de fuite de détails internes en production).
- Numéros de reçus et matricules : compteurs atomiques par école (aucune collision possible en concurrence).
- Emploi du temps : écritures sérialisées par un verrou consultatif PostgreSQL pour éviter les conflits de créneaux concurrents.

> Les jetons de session sont conservés dans `localStorage` (seules données stockées côté navigateur ; aucune donnée métier).
> Pour un durcissement supplémentaire en production, il est possible de passer le refresh token en cookie `HttpOnly`.

### API (résumé) — préfixe `/api`
| Domaine | Endpoints |
|---|---|
| Auth | `POST /auth/register-school` · `/auth/login` · `/auth/refresh` · `/auth/logout` · `GET /auth/me` · `POST /auth/change-password` |
| Super Admin | `GET /superadmin/stats` · `/schools` · `PATCH /schools/:id/approve\|reject\|suspend\|activate` · `DELETE /schools/:id` · `POST /schools/:id/admins` · `GET /users` · `PATCH /users/:id/active` · `POST /users/:id/reset-password` · `GET /audit` |
| École | `GET/PUT /school` · `GET /school/stats` · `/users` (CRUD, admin) · `/users/directory` · `/users/teachers` |
| Pédagogie | `/classes` · `/subjects` · `/rooms` · `/students` (+ `PATCH /:id/validate`) · `/enrollments` · `/schedule` · `/grades` · `/absences` |
| Finances | `/finance/fee-plan` · `/payments` |
| Devoirs | `/homeworks` · `POST /homeworks/:id/submit` · `/submissions` (+ `PATCH /:id/grade\|acknowledge`) |
| Communication | `/messages` · `/announcements` · `/audit` · `/notifications` |

## Tests
Test d'intégration de bout en bout (44 vérifications : inscription → Pending → approbation → suspension, isolation entre écoles,
permissions par rôle, conflits d'emploi du temps, paiements/reçus, soft delete, refresh token) :
```bash
cd server
npm run db:reset        # données de démonstration propres
npm run dev             # terminal 1
npm run test:smoke      # terminal 2
```

## Écarts volontaires par rapport à l'application d'origine
- **Supprimés car sans objet en SaaS** : le sélecteur de rôle de démonstration (remplacé par une vraie connexion), le bouton « Reset » des données,
  et le guide de déploiement mono-école (remplacé par ce README).
- **Corrigé** : la relance de solde envoyait toujours le message à un parent codé en dur (`user-parent-1`) ; elle cible désormais le compte parent réel de l'élève.
- **Ajoutés** : écran de modification du barème de frais (indispensable pour une nouvelle école), « Comptes & Accès », « Mon établissement »,
  capacité de classe contrôlée par le serveur (dépassement possible après confirmation explicite, comme avant).
- Les moyennes/soldes affichés (`calculateStudentAverages`, `getStudentFinancialBalance`) restent calculés côté client **à partir des données du serveur**
  (affichage en lecture seule). Toutes les règles d'écriture (conflits, permissions, doublons, capacité, suppressions) sont appliquées par le serveur.
- Les pièces jointes (devoirs, messages) restent des **noms de fichiers** comme dans l'application d'origine ; le stockage réel de fichiers n'est pas implémenté.
