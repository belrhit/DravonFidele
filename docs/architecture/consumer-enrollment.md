# L2-02 — Adhésion et identité client

## Contrats HTTP

Routes sous `/v1/consumer`. Les requêtes POST exigent l’origine Web configurée et un corps JSON. Les réponses sont sans cache. Les erreurs suivent `{ statusCode, message }`.

| Route                               | Corps ou réponse                                | Accès                                          |
| ----------------------------------- | ----------------------------------------------- | ---------------------------------------------- |
| GET `/programs/:programId`          | Nom, description publique et moteur             | Public, si programme éligible                  |
| POST `/programs/:programId/enroll`  | `{ email, marketing? }`, 202 générique          | Public, limité                                 |
| POST `/programs/:programId/confirm` | `{ token }`, 204 et cookie consommateur         | Preuve du contrôle de l’adresse et du contexte |
| POST `/recover`                     | `{ email }`, 202 générique                      | Public, limité                                 |
| POST `/recover/confirm`             | `{ token }`, 204 et cookie consommateur         | Preuve du contrôle de l’adresse                |
| GET `/session`                      | Identité de la session et expiration            | Cookie consommateur                            |
| GET `/enrollments`                  | Adhésions de la session avec version historique | Cookie consommateur                            |
| POST `/logout`                      | `{}`, révocation et 204                         | Cookie consommateur si présent                 |

## Politique technique

L’adresse ASCII est débarrassée des espaces périphériques et mise en minuscules. Les points et alias `+` sont conservés. L’identité globale sert à retrouver les adhésions de cet utilisateur. Chaque adhésion a un tenant, un programme et une version vérifiés par une clé étrangère composite. Aucune route Owner ou Tech Admin n’expose ces identités.

Les liens aléatoires de 32 octets expirent après 15 minutes. La base conserve leur empreinte SHA-256 et les horodatages de demande, consommation et révocation. Un nouvel envoi révoque les liens actifs équivalents par adresse normalisée, finalité et programme. La limitation mémoire L1 est partagée avec des espaces de noms dédiés. Elle applique 20 demandes par IP, 5 par adresse et 20 confirmations par IP sur 15 minutes. Ces valeurs sont des limites techniques locales à réévaluer avant un déploiement multi-instance.

L’URL stocke le lien dans le fragment. Le client retire ce fragment, garde le secret en mémoire et attend un clic avant tout POST. Les réponses de confirmation distinguent un lien invalide ou révoqué (401), déjà consommé (409), expiré (410) et un programme devenu indisponible (404). Le cookie consommateur est distinct du cookie commerçant, avec `HttpOnly`, `SameSite=Strict`, 8 heures, et `Secure` obligatoire en production. Une confirmation révoque le cookie consommateur antérieur présenté par le navigateur. La récupération fonctionne indépendamment de l’éligibilité commerciale du programme, pour préserver la consultation des adhésions existantes.

Pour une première adhésion, la confirmation verrouille l’identité et prend un verrou partagé sur le programme et le tenant. Elle choisit la dernière version publiée, consomme la preuve, puis enregistre l’adhésion et la session dans la même transaction. Un compte existant conserve son rattachement. Le consentement marketing est facultatif, séparé et enregistré lors de la première adhésion seulement. La preuve conserve le libellé, le lien utilisé et la date de confirmation. La gestion du retrait et la durée de conservation des preuves et demandes restent à définir.

L’éligibilité publique exige un tenant actif, une version publiée et un abonnement manuel intégralement payé, commencé et non annulé. Le contrôle utilise le jour contractuel de Casablanca, une fin de contrat exclusive et les 14 jours calendaires qui suivent. Il écarte les paiements annulés et revérifie les droits à la première confirmation. L2-01 ne fournit aucun autre état de suspension du programme. Les conditions descriptives de fidélité, la consommation et le calcul des soldes relèvent des lots suivants.

## Migration et recette Mac

La migration additive crée `consumers`, `consumer_enrollments`, `consumer_consents`, `consumer_links` et `consumer_sessions`. Les migrations précédentes restent en place. Pour un repli applicatif, laisser les nouvelles tables en place et arrêter les routes consommateur. Pour restaurer une sauvegarde, utiliser une instance isolée. Le scénario d’intégration applique la migration après préparation d’entreprises et de versions L2-01.

Dans le terminal normal VS Code, vérifier l’état Docker et les migrations existantes. Le statut Prisma peut signaler la nouvelle migration en attente. Exécuter la sauvegarde depuis la racine du projet avant toute application locale.

```bash
cd "$HOME/DevProjects/saas-fidelite"
docker compose ps
pnpm db:status

(
  umask 077
  backup=$(mktemp "$PWD/backups/pre-l202.XXXXXXXX") &&
    docker compose exec -T postgres sh -c \
      'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup" &&
    test -s "$backup" &&
    docker compose exec -T postgres pg_restore --list < "$backup" > /dev/null &&
    printf 'Sauvegarde vérifiée : %s\n' "$backup" &&
    pnpm db:migrate &&
    pnpm db:status
)
pnpm verify
```

1. Activer `AUTH_LOCAL_EMAIL=true` dans `.env` et redémarrer les applications du projet avec `pnpm dev`. Le transport privé L1 écrit les liens dans `apps/api/.auth-mail/` et refuse la production.
2. Avec un tenant de recette actif et un abonnement manuel réglé ou en grâce, publier un programme depuis l’espace Owner. Ouvrir `http://127.0.0.1:3404/fidelite/ID_DU_PROGRAMME`.
3. Saisir un e-mail de test et ouvrir le lien dans la boîte locale. Vérifier que le simple chargement n’ouvre aucune session, puis cliquer sur **Confirmer**. Revenir au lien d’origine pour vérifier le refus du rejeu.
4. Publier V2 depuis l’espace Owner. Confirmer une nouvelle adresse et vérifier son rattachement à V2. Récupérer la première adresse depuis `/fidelite`, vérifier qu’elle reste en V1, puis tester la déconnexion.
5. Vérifier les formulaires sur un écran étroit et les messages de lien expiré, déjà utilisé et remplacé. Garder les liens de la boîte locale hors des captures et des journaux partagés.
