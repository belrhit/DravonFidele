# Fondation des données multi-tenant

Le client Prisma et Prisma Migrate sont épinglés à la même version dans le workspace API. Prisma génère les types et délègue l'intégrité au moteur PostgreSQL. Les migrations SQL sont relues et versionnées dans `apps/api/prisma/migrations`. Le client est généré lors de la compilation. Le fournisseur NestJS détient une instance par application et ferme les connexions à l'arrêt.

- `tenants` porte l'entreprise avec un UUID et un slug globalement unique. Le fuseau IANA et la locale sont saisis séparément.
- `users` porte les identités globales. L'email normalisé est obligatoire, déjà nettoyé, en minuscules et globalement unique. Les identifiants d'authentification seront traités dans leur ticket.
- `tenant_memberships` utilise la clé primaire `(tenant_id, user_id)`. Un utilisateur peut appartenir à plusieurs entreprises. La clé étrangère `(tenant_id, invited_by)` garantit qu'un inviteur renseigné appartient à la même entreprise. Un index inverse permet de retrouver les entreprises d'un utilisateur.
- `locations` appartient à un tenant obligatoire. L'unicité de `(tenant_id, id)` fournit la cible des futures clés étrangères composites et couvre la lecture préfixée par tenant.

Les UUID sont générés dans PostgreSQL. Les dates représentent des instants en `timestamptz(3)`, sérialisables en UTC. Les fuseaux des entreprises et établissements servent à afficher les heures locales. Les valeurs d'état sont des chaînes obligatoires. Les transitions restent à définir dans les tickets concernés.

Les clés étrangères restreignent les mises à jour de clés et les suppressions de lignes référencées. Les clés composites protègent les relations. Les futures requêtes doivent résoudre le tenant depuis un contexte serveur vérifié puis filtrer par tenant et établissement. Les tests vérifient cette fondation de données. Les tests complets de permissions T08 suivront avec les guards.

La migration initiale est transactionnelle. Une erreur annule ses changements de schéma. Pour une migration échouée recensée par Prisma, vérifier l'état de la base avant de marquer la tentative comme annulée et de la rejouer. Après une migration appliquée, privilégier une migration corrective versionnée. Conserver une sauvegarde locale avant une opération destructive et valider sa restauration dans une base isolée.
