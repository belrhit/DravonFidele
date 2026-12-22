# ADR 0001 — Pourquoi un monolithe modulaire et deux applications dans le même dépôt

Statut technique accepté pour L0.

L'API NestJS est le seul backend applicatif. Ses futurs modules porteront les frontières de domaine et les autorisations serveur. Les opérations qui doivent rester cohérentes pourront partager une transaction PostgreSQL au sein du même backend.

Next.js sert la présentation dans un processus dédié. La séparation permet de tester et de démarrer chaque application indépendamment. Elle implique deux processus en développement, un contrat HTTP versionné et une origine CORS explicite. Les workspaces rassemblent configurations et contrats typés dans un même dépôt pour permettre des changements atomiques.

PostgreSQL est le seul service local orchestré par Compose. Le choix des migrations, de la couche d'accès aux données et de la structure des entités attend la validation du périmètre métier.
