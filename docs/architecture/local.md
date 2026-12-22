# Architecture locale

| Composant  | Répertoire        | Responsabilité en L0                               |
| ---------- | ----------------- | -------------------------------------------------- |
| Web        | `apps/web`        | Page de diagnostic Next.js                         |
| API        | `apps/api`        | Démarrage NestJS, configuration et statut HTTP     |
| Contrats   | `packages/shared` | Point d'entrée TypeScript pour les futurs contrats |
| PostgreSQL | `compose.yaml`    | Instance de développement avec volume local        |

Le Web, l'API et le port hôte PostgreSQL sont accessibles sur IPv4 loopback. Les ports hôte par défaut sont respectivement 3404, 4404 et 5444. Compose isole ses ressources sous le projet `saas_fidelite`. L'API autorise uniquement l'origine configurée pour les appels CORS. Les appels d'authentification acceptent les cookies depuis cette origine. Voir le [contrat d’authentification](auth-api.md). Les futurs contrôles d'accès doivent être appliqués côté serveur. La route `GET /v1/health` qualifie la disponibilité du processus HTTP. Compose vérifie PostgreSQL séparément via `pg_isready`.

Voir [ADR 0001](../adr/0001-monolithe-modulaire.md) et le [cadrage produit](../product/01_Cadrage_fonctionnel_MVP_SaaS_fidelite_V1.1.md).
