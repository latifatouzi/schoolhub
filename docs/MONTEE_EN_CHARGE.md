# SaaS en production et gestion de *n* utilisateurs

Ce document répond à la consigne : « Notre application SaaS sera utilisée par *n* utilisateurs : essayez de voir comment la gérer. »
Il explique ce que fait déjà le code, les chiffres mesurés, puis les étapes pour mettre la plateforme en ligne et la faire grandir.

---

## 1. Ce que le code fait déjà pour tenir la charge

| Mécanisme | Où | Effet pour *n* utilisateurs |
|---|---|---|
| **Serveur sans état** (JWT + refresh tokens en base) | `middlewares/auth.js`, `services/tokens.js` | N'importe quelle instance du serveur peut traiter n'importe quelle requête : on peut lancer 2, 3, 10 copies derrière un répartiteur de charge. |
| **Pool de connexions PostgreSQL** réglable | `config/db.js` (`DB_POOL_MAX`) | 10 à 20 connexions servent des centaines d'utilisateurs, car chaque requête ne dure que quelques millisecondes. |
| **Index sur `school_id`** (+ date, classe, élève, destinataire) | `db/schema.sql` | Les requêtes d'une école ne parcourent jamais les données des autres : le temps de réponse ne dépend pas du nombre d'écoles. |
| **Filtre par année scolaire** sur notes, absences, paiements | `?academicYear=` (API) + `AppContext` (client) | Les réponses restent légères même après plusieurs années d'historique. |
| **Compression gzip** des réponses | `app.js` (`compression`) | Jusqu'à 80 % de données en moins sur le réseau, utile sur mobile (parents). |
| **Limitation de débit par utilisateur** (et non par IP) ; connexions : seuls les échecs comptent | `app.js` (`RATE_LIMIT_PER_MIN`), `routes/index.js` | Toute une classe peut se connecter depuis le même Wi-Fi scolaire (même IP) sans se bloquer, tout en empêchant de deviner un mot de passe (30 échecs / 15 min). |
| **Chargement à la demande** des tableaux BI | `SchoolLayout.tsx` (`React.lazy`) | Parents et élèves ne téléchargent pas la librairie de graphiques. |
| **Écritures concurrentes sûres** | compteurs atomiques, verrou consultatif sur l'emploi du temps | Deux secrétaires qui encaissent en même temps n'obtiennent jamais le même n° de reçu. |
| **Isolation par école à 3 niveaux** | jeton → `school_id` ; `WHERE school_id = $n` ; clés étrangères composites | Plus d'écoles ne veut pas dire plus de risque de fuite. |

## 2. Mesure réalisée

Test de charge avec **autocannon** sur une petite machine (**2 vCPU**), PostgreSQL 18, données de démonstration (2 écoles, 210 élèves, ~10 000 notes) :

- **200 connexions simultanées** pendant 20 s, mélange réaliste : calendrier et devoirs (parents), évaluations et emploi du temps (enseignants), élèves et BI (direction), écoles A et B ;
- **≈ 700 requêtes / seconde**, latence médiane 268 ms, **p99 = 570 ms**, **0 erreur**.

Un utilisateur réel fait environ une requête toutes les 5 à 10 secondes : 700 req/s correspondent donc à **plusieurs milliers d'utilisateurs actifs en même temps** sur une seule instance, sous l'exigence du cahier des charges (réponse < 2 s, ~500 utilisateurs simultanés).

Reproduire : `npm i -g autocannon`, puis `RATE_LIMIT_PER_MIN=10000000 DB_POOL_MAX=20 npm start` (dossier `server`) et lancer un test sur `/api/calendar` avec un jeton.

## 3. Mettre la plateforme en ligne (SaaS)

### Option recommandée : un seul service sur Railway (ou Render)
L'API Express sert aussi l'interface React compilée : **une seule URL, pas de problème de CORS**.

1. Poussez le projet sur GitHub (le `.gitignore` exclut déjà `node_modules`, `dist` et `.env`).
2. Railway → **New Project → Deploy from GitHub repo**. Le `Dockerfile` à la racine est détecté automatiquement.
3. **+ New → Database → PostgreSQL**. Dans le service de l'application, onglet *Variables* :
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `JWT_SECRET` = une longue chaîne aléatoire (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
   - `NODE_ENV=production`, `DB_SSL=true` si l'hébergeur l'exige, `CLIENT_URL=https://<votre-domaine>`
   - `SUPER_ADMIN_PASSWORD` = un mot de passe fort, entre guillemets s'il contient `#`
4. *Settings → Networking → Generate Domain* : `https://<nom>.up.railway.app`, avec HTTPS automatique.
5. Vérifiez `https://<nom>.up.railway.app/api/health`.

Le conteneur exécute `db/init.js` (schéma idempotent, met à jour une base existante sans perte) puis `db/seed.js` (écoles de démonstration, ignorées si déjà présentes) au démarrage.
**En vraie production**, retirez `node src/db/seed.js` de la commande du `Dockerfile` et compilez l'interface sans `VITE_SHOW_DEMO`.

Sans Docker : commande de build `npm run build`, commande de démarrage `npm run start:demo` (ou `npm start`), depuis la racine.

### Autres options
- **docker compose** (VPS, PC de démonstration) : `docker compose up -d` lance PostgreSQL et l'application sur `http://localhost:5000`.
- **Démonstration rapide depuis votre PC** : `cloudflared tunnel --url http://localhost:5000` donne une URL HTTPS temporaire.
- **Nom de domaine** : enregistrement CNAME `app.mondomaine.tn` vers l'hébergeur ; le certificat HTTPS est automatique.

## 4. Faire grandir la plateforme

| Palier | Utilisateurs actifs simultanés | Configuration |
|---|---|---|
| 1 | jusqu'à ~1 000 (quelques écoles) | 1 instance (1 vCPU / 1 Go), PostgreSQL managé, `DB_POOL_MAX=10` |
| 2 | 1 000 à 5 000 (dizaines d'écoles) | 2–3 instances (*replicas*), `DB_POOL_MAX=20` par instance, **PgBouncer** devant PostgreSQL |
| 3 | au-delà | autoscaling, **Redis** (cache des tableaux BI, limitation de débit partagée), réplique PostgreSQL en lecture pour la BI, CDN pour l'interface |

Règles à respecter en passant à plusieurs instances :

- **Cache** : toute clé de cache doit contenir l'école (`bi:general:<school_id>:<année>`), sinon l'école B peut recevoir le résultat de A.
- **Limitation de débit** : avec plusieurs instances, stockez les compteurs dans Redis (`rate-limit-redis`).
- **Fichiers** (pièces jointes, corrigés) : aujourd'hui seuls les noms sont stockés ; pour de vrais fichiers, utilisez S3 / Cloudflare R2 avec un préfixe par école (`ecoles/<school_id>/…`) et des URL signées de courte durée.
- **Tâches planifiées** (relances d'impayés) : une seule instance, ou une file (BullMQ), et l'école toujours passée explicitement.
- **Somme des connexions** : `instances × DB_POOL_MAX` doit rester sous la limite de PostgreSQL (souvent 100), sinon passez par PgBouncer.

## 5. Sécurité et exploitation

- Sauvegarde quotidienne de PostgreSQL, conservée 30 jours, avec une restauration testée chaque trimestre.
- Surveillance de `/api/health` (UptimeRobot) et des erreurs (Sentry).
- Deuxième barrière possible côté base : **Row Level Security** PostgreSQL (`USING (school_id = current_setting('app.school_id')::uuid)`), en se connectant avec un rôle non propriétaire des tables.
- Relancez `npm run test:smoke` (89 vérifications, dont l'isolation dans les deux sens) avant chaque mise à jour.
