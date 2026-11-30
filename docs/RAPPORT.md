# Rapport de transformation

## 1. Fonctionnalités réalisées

**Multi-écoles / SaaS** — inscription d'établissement (statut Pending), approbation / refus motivé / désactivation / réactivation / suppression par le
Super Admin, administrateurs supplémentaires par école, isolation stricte des données (applicative **et** par clés composites PostgreSQL).

**Authentification** — connexion JWT + refresh tokens rotatifs, déconnexion avec révocation, changement et réinitialisation de mot de passe,
refus explicite selon le statut de l'école (en attente / refusée / désactivée), 6 rôles, routes protégées côté serveur et client.

**Super Admin** — tableau de bord global (écoles, élèves, enseignants, utilisateurs), gestion des écoles (recherche, filtre, pagination), gestion des
utilisateurs de la plateforme (activer/désactiver, réinitialiser le mot de passe), journal de plateforme.

**Admin d'école** — « Comptes & Accès » (CRUD enseignants / parents / élèves / comptables, affectations classes & matières, liaison élève),
« Mon établissement » (profil, statistiques, remplissage des classes), plus tous les modules d'origine avec droits complets.

**Modules d'origine conservés, branchés sur PostgreSQL** — élèves & pré-inscriptions (matricule atomique, radiation logique, historique `enrollments`),
classes/matières/salles (règles de suppression), emploi du temps (conflits enseignant/salle/classe côté serveur), notes & bulletins, absences et
justificatifs, finances (barème éditable, paiements, reçus uniques, notification automatique au parent), devoirs et rendus, messagerie avec règles RBAC et
messages immuables, annonces et rectificatifs, journal d'audit, journal des notifications.

**Interface** — responsive (menu tiroir mobile), tableaux avec recherche/filtres/pagination, formulaires validés, notifications (toasts) de succès/erreur,
pages de connexion et d'inscription.

## 2. Ce qui a été vérifié dans l'environnement de développement

L'environnement dont je disposais n'avait **ni accès réseau (npm), ni PostgreSQL**. Je n'ai donc **pas pu démarrer le serveur ni l'interface**.
Vérifié statiquement :

| Contrôle | Résultat |
|---|---|
| Syntaxe de tous les fichiers serveur (`node --check`) | OK |
| Typage TypeScript du client (contrats contexte ↔ 40 composants/pages, avec test négatif prouvant que le contrôle détecte les erreurs) | 0 erreur |
| Cohérence nombre de paramètres `$n` ↔ valeurs sur 121 requêtes SQL | OK (3 faux positifs expliqués) |
| Intégrité référentielle et contraintes des données de démo (ids, énumérations, notes 0–20, formats d'heure) | OK |
| Logique de détection de conflits d'emploi du temps (8 cas : enseignant, salle, classe, créneaux adjacents, autre jour, plage invalide, modification) | OK |
| Suppression des alertes natives, retours synchrones convertis en `await` | OK |

## 3. Ce qui reste à exécuter chez vous (non testé en conditions réelles)

1. `npm install` des deux projets puis `npm run db:init && npm run db:seed` (applique réellement le schéma SQL sur PostgreSQL ≥ 15).
2. `npm run test:smoke` (44 vérifications d'intégration prêtes à l'emploi).
3. Parcours manuel de l'interface avec chaque rôle, `npm run build` du client.

Des erreurs mineures sont possibles à cette première exécution (du SQL ou des types React n'ayant jamais tourné). Elles se corrigent rapidement : envoyez-moi
le message d'erreur exact.


## 3. Version 3 — compléments demandés

- **Contrôles et devoirs surveillés** : nouvel onglet « Contrôles & Examens » ; l'enseignant (ses classes) ou la direction programme un contrôle,
  un devoir surveillé, un examen, un oral ou un oral de synthèse avec date, heure, durée, salle et consignes. Conflits (même classe ou même salle au
  même moment) refusés ; familles notifiées ; changement de date notifié.
- **Calendrier scolaire** : vue mensuelle et liste des prochaines échéances réunissant devoirs, évaluations et événements (vacances, jours fériés,
  réunions, sorties), filtrable par classe et par type ; chaque rôle ne voit que son périmètre.
- **Directeur** : nouveau rôle de pilotage (tout le périmètre pédagogique et BI, sans gestion des comptes, des paramètres ni des encaissements).
- **Business Intelligence** : 10 tableaux de bord (vue générale, financier, pédagogique, absences, enseignants, inscriptions, communication,
  ressources, alertes précoces, stratégie) calculés en SQL pour l'école du jeton uniquement ; prévisions par régression linéaire, corrélation
  absences/résultats, scores de risque, simulation de scénarios, recommandations automatiques.
- **n utilisateurs** : filtre par année, index, compression, pool configurable, chargement à la demande, mesure de charge (≈ 700 req/s, p99 570 ms
  sur 2 vCPU) — voir `MONTEE_EN_CHARGE.md`.
- **Corrections** : mot de passe Super Admin tronqué par le `#` du fichier `.env` ; création de devoir sans consigne refusée ; notes et emploi du
  temps vides pour les parents / élèves (filtre sur la première classe) ; CORS en développement selon le port de Vite.
