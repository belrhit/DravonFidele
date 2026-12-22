# 01 — Cadrage fonctionnel détaillé du MVP

**Produit :** plateforme SaaS multi-tenant de fidélité digitale  
**Statut :** approche MVP, lancement Maroc et paiement manuel des abonnements validés ; règles métier restantes à arbitrer avant Codex  
**Version :** 1.1 — 23 novembre 2026  
**Sources de référence :** `02_Specifications_techniques_architecture.pdf` (6 pages, 18/11/2026) ; `07_Ecrans_wireframes_checklists.xlsx` (onglets « Écrans » S01–S26, « Wireframes », « Checklist E2E » T01–T14).

> **Discipline documentaire :** les références Sxx et Txx proviennent du classeur. Les choix restreignant le périmètre (tampons seuls au départ, un modèle simple de récompense, statistiques minimales, priorités P0/P1/P2) sont des **propositions de cadrage**, et non des faits déjà décidés dans les fichiers. Le pays de lancement (Maroc) et le paiement manuel des abonnements sont désormais **validés par le porteur du projet**. Les tarifs, la conformité juridique locale et les comptes Wallet restent à valider.

## 0. Décisions confirmées — 23 novembre 2026

- **Marché initial : Maroc.** L'architecture doit prendre en charge d'autres pays sans refonte (`country_code`, devise ISO, langue et fuseau horaire configurables). **MAD** est la devise proposée pour les tarifs marocains, à confirmer dans la grille tarifaire ; aucun prix n'est fixé ici.
- **Règlement de l'abonnement SaaS : 100 % manuel pour le MVP.** Les commerçants paient en dehors de la plateforme selon une procédure commerciale à définir (par exemple virement ou autre canal accepté). Aucun checkout, collecte de carte bancaire, Stripe Billing ni webhook de paiement en V1.
- **Activation par l'administrateur plateforme :** ce dernier enregistre le règlement reçu (date, montant et devise, référence facultative selon le canal, période couverte), attribue ou renouvelle un abonnement et applique le plan/quotas. Chaque action sensible est auditée et protégée contre les doubles validations.
- **Interface commerçant :** affichage du plan, du statut, des dates et des instructions de règlement ; statut « en attente de validation » jusqu'à activation effective. **Aucun commerçant ne peut s'auto-activer par l'API.**
- **Évolutivité :** un futur prestataire de paiement pourra être ajouté derrière des services de souscription et de facturation, sans couplage aux programmes de fidélité. Cela reste hors MVP.
- **Attention :** ces décisions sur la facturation concernent le **paiement des abonnements au SaaS**, pas les achats effectués chez le commerçant ni les transactions de fidélité.

## 1. Vision, proposition de valeur et résultat attendu

La plateforme permet à des commerçants disposant d'un ou plusieurs établissements de créer un programme de fidélité, de proposer une carte digitale à leurs clients, d'enregistrer de manière fiable les passages donnant droit à un tampon et de délivrer une récompense sans double utilisation. Les cartes peuvent être ajoutées à Apple Wallet et Google Wallet lorsque les intégrations et les autorisations des fournisseurs sont prêtes ; une carte web sert de solution alternative.

**Pour le commerçant :** créer une fidélité sans cartes papier, piloter les employés autorisés, observer l'activité réelle des programmes, rester propriétaire de ses données.  
**Pour l'employé :** scanner rapidement, vérifier l'état et valider une opération avec confirmation, sans possibilités de fraude triviale ni écriture hors ligne.  
**Pour le client final :** rejoindre un programme sans créer un mot de passe obligatoire, retrouver sa carte, connaître son solde et bénéficier d'une récompense.  
**Pour l'éditeur SaaS :** commercialiser un service multi-tenant avec plans et quotas, support minimal, traçabilité, facturation et base technique maintenable.

### Hypothèse métier du MVP (à confirmer)

- **Type initial :** carte à tampons ; les programmes à points, cashback ou solde monétaire sont reportés.
- **Règle initiale :** 1 tampon par opération éligible validée par un employé ; seuil de `N` tampons strictement positif ; 1 récompense définie par programme.
- **Consommation :** une récompense est éligible à partir du seuil ; lors d'une consommation validée, le serveur déduit atomiquement les `N` tampons et journalise une unique utilisation. Exemple à confirmer : 12 tampons avec seuil 10 → 2 tampons restants après utilisation. Le modèle exact de matérialisation des récompenses (`available/reserved/consumed`) doit être tranché avant le schéma de données.
- **Tarification :** un nombre de programmes actifs limité par le plan, paramétré côté serveur et non codé en dur dans l'interface. Proposer **1 programme actif par entreprise au tarif d'entrée** à titre d'hypothèse, sans limiter la capacité structurelle à plusieurs programmes.
- **Sites :** l'architecture et le parcours prennent en charge plusieurs établissements et des permissions par établissement dès le MVP.
- **Terminal employé :** PWA mobile avec caméra ; **aucune attribution hors connexion**.
- **Données :** le backend et PostgreSQL sont la source de vérité, pas le contenu affiché dans Wallet.

## 2. Périmètre et niveaux de priorité

**P0 = indispensable pour le lancement public commercial**, avec tests E2E et suivi des dépendances externes. **P0-PILOTE = indispensable pour un test fermé** chez des commerçants sélectionnés, avec activation des abonnements manuelle et auditée. **P1 = premier enrichissement après validation terrain.** **P2 = explicitement hors MVP.**

| Domaine / module | Priorité | Ce que livre la V1 | Hors V1 / limite |
|---|---|---|---|
| Identité et accès | P0-PILOTE | Compte owner, vérification email, login, reset, sessions sûres, MFA owner/admin, invitation employé | SSO entreprise, OAuth social |
| Tenant, établissements, RBAC | P0-PILOTE | Création société, timezone, établissement, rôles owner/manager/employee, affectation site, permissions serveur | Organisation multi-franchise complexe |
| Programme de fidélité | P0-PILOTE | Programme tampons, seuil, récompense unique, branding simple, brouillon/publication/suspension, version de règle | Points, tiers VIP, règles conditionnelles complexes |
| QR public et adhésion | P0-PILOTE | QR opaque d'inscription, formulaire mobile minimal, anti-abus, consentements distincts, déduplication | Form builder entièrement libre, campagnes acquisition |
| Compte fidélité et carte web | P0-PILOTE | Identifiant opaque de carte, solde serveur, état actif/révoqué, consultation sécurisée, fallback web | Carte NFC, paiement depuis la carte |
| Scanner et ledger | P0-PILOTE | Scan lecture seule, confirmation tampon, idempotence, verrouillage/concurrence, audit, annulation compensatoire manager | Mode offline, POS intégré |
| Récompense | P0-PILOTE | Éligibilité, consommation unique et atomique, conflit 409 pour usage concurrent, historique | Catalogue multi-niveaux, stocks complexes, cadeaux prépayés |
| Apple Wallet | P0 pour promesse Wallet | Pass signé, lien d'ajout, barcode, mise à jour via service PassKit, état d'émission | NFC Apple, notifications marketing garanties |
| Google Wallet | P0 pour promesse Wallet | Issuer/classe/objet, lien signé d'ajout, mise à jour, tests réels ; publication soumise à approbation | Smart Tap, proximité garantie |
| CRM minimum | P0-PILOTE | Liste et fiche client, recherche basique, activité, consentements, masquage des données, pagination | Segmentation avancée et scoring |
| Données et droits individuels | P0 | Retrait de consentement, export client, circuit traçable de suppression/anonymisation selon politique validée | Automatisation exhaustive complexe |
| Dashboard | P0-PILOTE | Nombre de cartes, opérations validées, récompenses consommées, tendance simple, filtres période/site | Attribution revenue, BI avancée, prévisions |
| Plans, quotas et abonnements manuels | P0-public | Plans et quotas contrôlés au serveur, règlement hors plateforme, vérification et activation admin, renouvellement, expiration, historique/audit | Checkout, Stripe, webhook de paiement, prélèvement et recouvrement automatisés |
| Marketing/légal | P0-public | Accueil, offre/tarifs, contact, mentions/conditions, confidentialité, cookies si nécessaires | CMS marketing avancé |
| Admin éditeur/support | P0-PILOTE | Vue santé des tenants, statut, suspension justifiée, événements techniques, accès support contrôlé et audité | Lecture libre des données clients |
| Campagnes marketing automatisées | P2 | Aucune diffusion en masse depuis la V1 | Éditeur de campagnes, SMS, push promotionnel |
| Parrainage / avis | P2 | Non inclus | Récompense parrainage et collecte d'avis |
| Géolocalisation / NFC | P2 | Ne pas en faire une promesse commerciale | Proximité Apple/Google, Smart Tap |
| Cadeaux prépayés / argent stocké | Exclu | Exclusion explicite | Validation juridique/fiscale préalable |

**Nuance :** le PDF décrit Apple/Google Wallet et Stripe comme cibles d'intégration. **Stripe est explicitement écarté du MVP par décision produit ultérieure.** L'accès public aux Wallet reste conditionné aux comptes, certificats et approbations nécessaires.

## 3. Profils et modèle d'autorisation

| Profil | Capacités P0 | Limitations |
|---|---|---|
| **Owner commerçant** | Paramétrer société/sites, programmes, membres, plans, consulter KPI et CRM, demander exports | N'accède qu'aux données de ses tenants ; opérations sensibles auditées |
| **Manager** | Gérer les programmes si délégué, scanner, voir activité de ses sites, corrections motivées, CRM selon habilitation | Ne peut pas accorder ses propres droits, changer owner ni voir les autres sites |
| **Employé** | Sélectionner site autorisé, scanner, ajouter tampons, effectuer une consommation explicitement autorisée | Pas d'export global, pas d'accès arbitraire aux données personnelles, pas de création de programme |
| **Consommateur** | S'inscrire, retrouver carte, consulter solde, retirer opt-in / demander droits via procédure sécurisée | N'accède qu'à ses propres données |
| **Superadmin plateforme** | Diagnostiquer état technique, abonnements, quotas et incidents | Pas de consultation libre du contenu client. Assistance exceptionnelle motivée, limitée dans le temps et auditée |

Chaque requête authentifiée résout le `tenant_id` à partir de la session ou du credential et contrôle l'autorisation **sur le serveur**. Les affectations d'établissements doivent être appliquées aux listes, fiches, scans, exports et jobs. La présence d'un identifiant connu d'un autre tenant ne donne aucun droit.

## 4. Parcours utilisateurs et erreurs attendues

### P01 — Première utilisation du commerçant

1. Owner visite l'accueil et les tarifs (S01/S02).
2. Crée son compte et vérifie son adresse (S03/S04).
3. Se connecte avec les protections requises (S05).
4. Configure société et premier site (S06).
5. Sélectionne une offre et voit les instructions de paiement hors plateforme (S07, S24). L’abonnement est **en attente de validation** jusqu’à confirmation par l’administrateur. Un accès pilote peut être accordé avec un statut d’essai explicitement tracé.
6. Accède au dashboard vide avec CTA de création (S08).

**Erreurs/états :** email déjà existant non révélateur, lien expiré, session interrompue, paiement déclaré mais non vérifié, compte sans plan, expiration ; une répétition de l’action admin ne doit pas accorder deux fois les mêmes droits.

### P02 — Création et publication d'un programme

1. Owner ouvre la liste des programmes (S09) et le constructeur (S10).
2. Définit nom, règle `N tampons`, récompense, dates, sites autorisés et identité visuelle simple.
3. Enregistre brouillon ; visualise un aperçu web/Wallet (S11).
4. Publie ; le serveur valide règle, entitlement et dates ; produit un QR d'inscription opaque (S12).
5. Teste l'inscription depuis un navigateur mobile.

**Erreurs/états :** valeurs incohérentes bloquées, quota dépassé traité sans publication, brouillon récupérable, programme expiré ou suspendu non inscriptible. Une modification sensible de règle publiée crée une version et une politique explicite pour les comptes existants, plutôt qu'une mutation silencieuse.

### P03 — Adhésion du consommateur

1. Le client scanne le QR public (S13).
2. Consulte identité du commerçant et termes ; renseigne les seuls champs obligatoires.
3. Accepte les conditions si juridiquement nécessaires, et choisit séparément l'opt-in marketing, facultatif et désactivé par défaut.
4. Le serveur valide les données, détecte un éventuel doublon et crée `customer` + `loyalty_account`.
5. Succès : Apple Wallet, Google Wallet et **carte web alternative** (S14), selon disponibilité.

**Erreurs/états :** QR périmé, rate limit, inscription répétée, service email indisponible, API Wallet en échec ; pas d'énumération d'identité lors de la récupération de la carte ; pas de données personnelles contenues dans le QR.

### P04 — Attribution d'un tampon par employé

1. Employé se connecte et choisit uniquement un établissement qui lui est affecté (S15).
2. Ouvre le scanner, donne permission caméra ou utilise une saisie manuelle **autorisée** (S16).
3. Le scan ne modifie rien ; l'API renvoie une vue minimale du compte (S17).
4. L'employé sélectionne « Ajouter 1 tampon » puis confirme.
5. L'API prend un verrou/une mise à jour conditionnelle, vérifie règles et permissions, écrit une seule entrée immutable de ledger, un audit et un événement outbox dans **une transaction**, puis renvoie le nouveau solde.
6. Le worker synchronise Apple/Google Wallet ; si un fournisseur échoue, le ledger reste valide et le worker réessaie.

**Erreurs/états :** caméra refusée, carte révoquée, mauvais site, mauvais tenant, réseau absent (aucune écriture locale), double clic, timeout puis retry avec la même clé idempotente.

### P05 — Utilisation de la récompense

1. Le serveur constate que le compte atteint le seuil et détermine son éligibilité.
2. L'employé autorisé voit la récompense proposée puis confirme la consommation (S17).
3. L'API vérifie sous transaction l'éligibilité et l'état, déduit le coût selon la règle validée et enregistre la consommation de façon atomique.
4. Deux demandes concurrentes pour **la même récompense** ne peuvent pas aboutir deux fois ; la seconde reçoit un conflit cohérent (ex. HTTP 409).
5. L'opération est auditée et le pass est mis à jour de manière asynchrone.

**Décision obligatoire avant Codex :** instant exact de la déduction des tampons, existence d'une instance de récompense « disponible », cas de plusieurs récompenses possibles et politique de correction.

### P06 — Gestion et correction

1. Owner/manager filtre les opérations par date, site, acteur (S18).
2. En cas d'erreur, l'opérateur autorisé fournit un **motif obligatoire**.
3. Le système crée une **écriture compensatoire** liée à l'original ; il ne supprime/modifie jamais la ligne historique.
4. Le nouveau solde est recalculable ; l'audit conserve qui, quoi, quand et pourquoi.

### P07 — Exploitation des données / conformité

1. Owner/manager voit liste et fiche client avec masquage des champs non autorisés (S19/S20).
2. Consentement marketing peut être retiré, indépendamment de l'adhésion fidélité.
3. Export ou demande de suppression passe par un workflow de droits, d'audit et de rétention validé juridiquement ; les preuves métier nécessaires sont anonymisées/pseudonymisées selon décision documentée.
4. Dashboard (S08) présente des **définitions d'indicateurs**. Une « visite » n'est pas assimilée à une visite réelle du magasin : en l'absence de POS, indiquer « opérations validées » ou définir explicitement le proxy.

### P08 — Souscription et paiement manuel du SaaS (Maroc, V1)

1. L'owner consulte les offres et choisit un plan (S02/S07/S24). Le système crée une demande de souscription `pending_payment`, sans accès payant anticipé.
2. Le commerçant reçoit les consignes de règlement hors plateforme et peut transmettre une référence ou un justificatif par le canal retenu (procédure à définir ; aucune validation automatique sur simple déclaration).
3. Le superadmin habilité vérifie effectivement le paiement reçu. Il enregistre une trace de règlement et valide l'abonnement dans une opération contrôlée, avec période, plan, état et quotas cohérents.
4. La validation/renouvellement est **idempotente**, journalisée (acteur, motif, horodatage) et impossible depuis les endpoints du commerçant.
5. Le commerçant voit le statut de son offre, les dates de début/fin et les instructions de renouvellement ; la politique d'expiration, de grâce et d'accès aux données reste à définir.
6. Un paiement en attente, rejeté ou non rapproché ne doit jamais activer automatiquement un plan. Les données du commerçant ne sont pas supprimées par simple expiration.

**Choix confirmé :** aucun checkout, webhook de paiement, Stripe Billing ou collecte de carte bancaire dans le MVP. La plateforme reste vendable avec un traitement humain des règlements, à condition que la procédure de paiement, les justificatifs, la fiscalité et les textes contractuels soient validés pour le Maroc.

## 5. User stories P0 et critères d'acceptation fonctionnels

| ID | User story | Critères d'acceptation minimaux |
|---|---|---|
| US-01 | En tant qu'owner, créer et vérifier un compte | Email unique normalisé ; token de vérification à usage unique ; lien expiré non réutilisable ; messages sans fuite d'existence |
| US-02 | En tant qu'owner, créer mon espace et établissement | Tenant créé une seule fois après soumission/retry ; timezone définie ; owner membre ; isolation réelle des ressources |
| US-03 | En tant qu'owner, inviter et révoquer un employé | Invitation unique/expirable ; affectation à un site ; révocation immédiatement effective sur APIs, y compris session active |
| US-04 | En tant qu'owner, publier mon programme | Seuil entier positif ; reward explicite ; sites valides ; quota contrôlé serveur ; état brouillon→publié ; règle versionnée |
| US-05 | En tant que commerçant, diffuser un QR public | URL opaque, sans PII ; affiche programme actif ; lien suspendu/expiré bloque l'adhésion |
| US-06 | En tant que consommateur, rejoindre un programme | Compte fidélité unique selon règle dédup ; consentement marketing refusé n'empêche pas inscription ; anti-spam, erreurs gérées |
| US-07 | En tant que consommateur, consulter ma carte | Identifiant de carte non devinable ; solde conforme au ledger ; accès/retrait sécurisés ; statut révoqué reflété côté serveur |
| US-08 | En tant que consommateur, ajouter ma carte Wallet | Apple `.pkpass` signé et testé ; Google objet/URL valide en mode approuvé ; fallback web toujours disponible ; état émis ≠ ajouté |
| US-09 | En tant qu'employé, scanner la bonne carte | Un scan seul n'attribue rien ; seuls sites permis ; carte inactive/refusée ; PII minimale ; panne réseau clairement signalée |
| US-10 | En tant qu'employé, attribuer 1 tampon | Confirmation avant mutation ; retry même `Idempotency-Key` = même résultat ; un seul ledger entry et outbox ; nouveau solde juste |
| US-11 | En tant qu'employé, consommer la récompense | Solde et règle vérifiés serveur ; transaction atomique ; double consommation concurrente impossible ; conflit déterministe |
| US-12 | En tant que manager, corriger une erreur | Droit autorisé ; motif obligatoire ; entrée inverse traçable ; entrée d'origine intacte ; solde cohérent |
| US-13 | En tant qu'owner, visualiser l'activité | Filtres date/site respectent scopes ; métriques définies ; état vide ; pas de métrique « chiffre d'affaires » sans source POS |
| US-14 | En tant qu'owner, rechercher mes clients | Pagination ; PII masquée selon rôle ; aucun IDOR/cross-tenant ; consentements visibles aux personnes habilitées |
| US-15 | En tant que client, retirer mon opt-in et exercer mes droits | Retrait daté et immédiatement respecté ; export exploitable ; procédure suppression/anonymisation traçable et conforme à la politique validée |
| US-16 | En tant qu’owner, demander et suivre un abonnement réglé manuellement | Offre et consignes visibles ; aucun droit payant sur simple déclaration ; activation/renouvellement réservé au superadmin ; traçabilité, idempotence et expiration contrôlées côté serveur |
| US-17 | En tant qu'admin plateforme, diagnostiquer un incident | Statut tenant, logs de service, erreurs sans accès ordinaire aux données clients ; action sensible motivée et auditée |

### Scénarios Gherkin critiques (normatifs)

**ACC-01 — Tampon idempotent**  
Étant donné un compte actif et un employé autorisé ; quand deux appels identiques avec la même clé idempotente arrivent, alors **une seule** écriture de ledger est ajoutée, le même résultat est retourné et une seule synchronisation logique est programmée.

**ACC-02 — Concurrence récompense**  
Étant donné une récompense éligible unique ; quand deux employés tentent simultanément de la consommer, alors **une seule** transaction réussit, la seconde reçoit une réponse de conflit et le solde n'est débité qu'une fois.

**ACC-03 — Isolation tenant**  
Étant donné deux entreprises A et B ; quand l'utilisateur A essaye d'accéder aux identifiants de B par URL, API, recherche, export ou traitement asynchrone, alors il n'obtient **aucune donnée de B**, même si les identifiants sont connus.

**ACC-04 — Panne Wallet**  
Étant donné une attribution valide ; quand Google/Apple Wallet renvoie une erreur temporaire, alors l'opération de fidélité reste enregistrée une seule fois ; le worker retente la mise à jour et remonte un état de synchronisation.

**ACC-05 — Révocation**  
Étant donné une carte révoquée ; quand un employé la scanne, alors la vérification serveur refuse toute nouvelle opération indépendamment du contenu encore visible dans un Wallet hors synchronisation.

**ACC-06 — Consentement**  
Étant donné un client ayant refusé le marketing ; quand il rejoint le programme, alors son compte fidélité est créé et **aucun** consentement marketing positif n'est inventé. Le retrait ultérieur est historisé.

**ACC-07 — Double validation manuelle d'un paiement**  
Étant donné une demande de souscription et un règlement déjà validé par le superadmin ; quand la validation est soumise deux fois (double clic, retry ou nouvel appel), alors un seul événement de paiement validé et une seule période d'abonnement sont enregistrés, sans duplicata de quota ni de droits.

## 6. Carte des écrans S01–S26 (classeur « Écrans »)

La priorité se rapporte à une **version simplifiée** de l'écran ; les fonctions avancées présentes dans les wireframes peuvent être différées.

| Réf. | Écran | Proposition MVP |
|---|---|---|
| S01 | Accueil marketing | P0-public : landing claire, CTA, contact |
| S02 | Tarifs | P0-public : offres validées et prix exacts |
| S03 | Inscription entreprise | P0 |
| S04 | Vérification email | P0 |
| S05 | Connexion / récupération / MFA | P0 |
| S06 | Onboarding entreprise | P0 |
| S07 | Choix plan/paiement | P0-public : choix d’offre, instructions de règlement externe, statut en attente ; **pas de checkout** |
| S08 | Dashboard | P0 simplifié, chiffres définis |
| S09 | Liste programmes | P0 |
| S10 | Constructeur | P0 limité au modèle tampons |
| S11 | Aperçu Wallet | P0 aperçu simple ; sophistication visuelle P1 |
| S12 | QR / kit d'impression | P0 QR et export imprimable simple |
| S13 | Inscription publique | P0 |
| S14 | Ajout Wallet / fallback | P0 si promesse Wallet publique |
| S15 | Connexion employé / établissement | P0 |
| S16 | Scanner caméra | P0 |
| S17 | Carte et opération | P0 |
| S18 | Historique / correction | P0 corrections tracées |
| S19 | Liste CRM | P0 recherche/pagination ; segmentation P1 |
| S20 | Fiche client / droits | P0 minimum conforme ; automatisation P1 |
| S21 | Employés / permissions | P0 |
| S22 | Campagnes / automatisations | P2 |
| S23 | Parrainage et avis | P2 |
| S24 | Facturation SaaS | P0-public : plan, historique de validation manuelle, dates, renouvellement et informations de contact |
| S25 | Superadmin/support | P0 diagnostic restreint |
| S26 | Légal / contact / cookies | P0-public |

### Orientations UX à conserver du classeur « Wireframes »

- **Constructeur :** progression claire Type → Règles → Design → Formulaire → Aperçu → Publication ; brouillon, validation en ligne, récapitulatif avant publication. Le MVP simplifie le nombre de réglages.
- **Scanner :** mobile-first, viseur caméra proéminent, action distincte de lecture, confirmation forte, état réseau visible, pas de mutation locale hors ligne.
- **Inscription :** formulaire court, consentement marketing séparé, succès proposant Wallet et web, comportement clair en cas de doublon.
- **Dashboard :** état vide pédagogique, filtres synchronisés, statistiques définies, ne pas inférer du revenu sans connexion POS.
- **Fiche client :** masque PII, pagination, consentements historisés, actions destructrices isolées.
- **Abonnement :** choix de plan et consignes de paiement hors application ; états `pending_payment`, `active`, `past_due/grace`, `expired` ; activation par superadmin uniquement.

## 7. Modèle métier minimal à préparer pour la conception technique

Entités initialement suggérées par le PDF : `tenants`, `users`, `tenant_memberships`, `locations`, `loyalty_programs`, `program_locations`, `customers`, `loyalty_accounts`, `ledger_entries`, `rewards`, `redemptions`, `passes`, `pass_devices`, `consent_records`, `outbox_jobs`, `audit_events`, `subscriptions`, `plans`, `tenant_entitlements`, `webhook_events`. **Adaptation MVP validée :** ajouter un registre `manual_payments` (ou équivalent) et des événements d’abonnement audités ; différer les champs Stripe et les `webhook_events` de paiement. Conserver des adaptateurs d’intégration externes lorsque nécessaires pour Wallet.

**Règles de conception non négociables :**

1. Toutes les données propres à un tenant ont un `tenant_id` non nul, avec contraintes et index tenant-scoped ; ce scope est inféré du contexte d'accès vérifié.
2. `ledger_entries` est immutable. Le solde est recalculable depuis ses écritures ; les corrections sont compensatoires, jamais des modifications silencieuses.
3. `idempotency_key` est unique au bon scope et l'enregistrement d'un événement outbox se fait dans la même transaction que l'écriture métier.
4. L'API détermine règles, seuils, consommations et permissions côté serveur ; elle ne fait pas confiance au solde ni au `tenant_id` transmis par le navigateur.
5. `consent_records` sépare finalités, version de notice, date et retrait.
6. `passes` matérialise l'état de synchronisation sans devenir la source de vérité du solde.
7. Les opérations de règlement/activation manuelle exigent une autorisation superadmin, un justificatif ou une référence selon la procédure commerciale, une piste d’audit et une idempotence explicite. Les éventuels webhooks d’autres intégrations sont authentifiés et dédupliqués.
8. Tout accès support élevé est exceptionnel, motivé et audité.

Architecture initiale recommandée par le PDF : Next.js/React/TypeScript, API NestJS dans un dépôt monorepo, PostgreSQL managé, outbox PostgreSQL + worker, objet privé compatible S3, Apple PassKit, Google Wallet. **Écart assumé : Stripe reporté hors MVP** au profit d’un module métier d’abonnements manuels. Redis/BullMQ reste facultatif ; pas de Kubernetes au démarrage.

## 8. Indicateurs de succès : définitions MVP

**Produit (observables sans POS) :**

- **Entreprises activées :** tenants dont l'owner a vérifié son email et publié au moins un programme.
- **Programmes publiés :** programmes en état `published` et non suspendus à la date de mesure.
- **Clients inscrits :** comptes fidélité créés, dédupliqués par programme selon la règle en vigueur.
- **Opérations de fidélité :** écritures de ledger issues d'attributions confirmées, hors corrections, sur la période et le site sélectionnés.
- **Récompenses utilisées :** consommations finales et uniques sur la période.
- **Taux d'utilisation récompense :** uniquement si numérateur/dénominateur et fenêtre d'éligibilité sont explicitement définis ; sinon reporté.
- **Wallet émis vs ajouté :** ne pas déduire un ajout réellement confirmé de la simple création d'un lien Wallet.

**Qualité (à mesurer en staging/pilote) :** aucune fuite cross-tenant au test ; aucune double écriture lors des retries ; aucune double consommation lors des races ; reprise opérationnelle après incident Wallet ; journaux non sensibles ; durée d'une transaction de scan mesurée avec vrai appareil et réseau ciblé (SLA à fixer après pilote).

## 9. Matrice de recette existante (T01–T14)

Les tests ci-dessous proviennent de la feuille « Checklist E2E » :

| Test source | Cible du cadrage | Moment d'exécution / remarque |
|---|---|---|
| T01 — Inscription + abonnement | US-01/02/16 | **Adaptation à la décision V1 :** inscription, plan choisi, demande en attente, validation manuelle par admin, accès activé ; le scénario Stripe de la source est reporté |
| T02 — Créer carte tampons | US-04/05 | P0-PILOTE |
| T03 — Inscription QR | US-06 | P0-PILOTE ; tester refus marketing |
| T04 — Apple Wallet | US-08 | Obligatoire pour annonce Apple Wallet ; iPhone physique/certificat valide |
| T05 — Google Wallet | US-08 | Obligatoire pour annonce Google Wallet ; compte test puis accès publication |
| T06 — Attribuer tampon | US-09/10 | Critique ; retry avec même clé |
| T07 — Reward concurrent | US-11 | Critique ; concurrence réelle |
| T08 — Isolation tenant | US-02/03/14 | Bloquant sécurité ; API, exports, jobs, cache |
| T09 — Paiement échoué / replay | US-16 | **Adaptation V1 :** paiement non reçu/refusé ne donne aucun droit ; double validation admin idempotente ; expiration/grâce testées. Variante webhook Stripe hors MVP |
| T10 — Sauvegarde / restauration | Résilience | Bloquant mise en production ; vérification du ledger |
| T11 — Wallet indisponible | US-08/10 | Critique ; retry worker sans double attribution |
| T12 — DSAR export/suppression | US-15 | Bloquant public selon obligations applicables et politique légale |
| T13 — Géolocalisation conditionnelle | Hors périmètre P2 | Test documentaire/informatif ; **aucune notification de proximité exigée** |
| T14 — Révocation / expiration | US-07/09 | Bloquant ; serveur refuse carte révoquée même avant mise à jour du pass |

**Note :** les T01–T14 sont présents dans les fichiers mais leur statut est **« À exécuter »**, pas « réussi » ; la conformité aux critères ne sera prouvée qu'après implémentation et exécution de la recette.

## 10. Contraintes non fonctionnelles et Definition of Done

### Sécurité et confidentialité

- Authentification robuste, session serveur protégée (`HttpOnly`, `Secure`, `SameSite`), MFA owner/admin, protections anti-enumération, rate limiting.
- RBAC **deny-by-default** avec contrôles IDOR/BOLA, scope établissement, validation des payloads et URLs/QR opaques.
- Secrets chiffrés et hors dépôt ; communications HTTPS ; stockage privé ; journalisation sans PII inutile.
- Politique RGPD/loi applicable, CGU/CGV, DPA, rétention et droit d'accès validés par professionnels compétents avant commercialisation ; ne pas confondre la confidentialité des clients du commerçant et les données de facturation de l'éditeur.

### Exploitation

- Environnements dev/staging/prod ; jeux de données synthétiques en dev ; clés fournisseurs de test sur staging.
- Pipeline CI : lint, typecheck, tests unitaires/intégration/E2E critiques, tests migrations, scan dépendances/secrets ; PR revue.
- Backups chiffrés et procédure de restauration **testée** ; journalisation des erreurs, alertes de workers et des intégrations externes, observabilité de la latence et traces des validations d’abonnements.
- Documentation de démarrage, architecture, schéma, variables d'environnement, procédures incident/restauration, API OpenAPI et critères d'acceptation liés aux tickets.
- Tous les comptes fournisseurs et le dépôt Git appartiennent à l'organisation propriétaire du SaaS, pas à une personne unique.

### « Done » d'une fonctionnalité P0

Une fonctionnalité est livrée seulement si son scénario passe de bout en bout sur staging, que les permissions/tenant scopes sont testés, que les états d'erreur/chargement/vide sont traités, que les opérations sensibles sont auditées, que les tests automatiques pertinents passent, et que sa documentation/API sont actualisées. **Une maquette fonctionnelle ne suffit pas.**

## 11. Décisions produit encore ouvertes — blocages à lever avant Codex

| ID | Décision | Proposition de départ | Bloque |
|---|---|---|---|
| D01 | Pays de lancement et internationalisation | **VALIDÉ : Maroc en premier ;** pays, langues, devises et fuseaux configurables ; MAD proposé pour la V1, langues prioritaires à arbitrer | Localisation, légal, onboarding |
| D02 | Encaissement abonnement et entité exploitante | **VALIDÉ : paiement manuel, sans intégration PSP/Stripe en V1.** Reste à définir l’entité exploitante, les canaux acceptés, la preuve de règlement et les documents commerciaux/fiscaux | Mise en vente, juridique, ops |
| D03 | Modèle commercial | Durées, montants, quotas, essai, renouvellement et politique de grâce à définir ; aucun prix inventé | Tarifs, plans, module admin |
| D04 | Fidélité V1 | Tampons uniquement ; 1 reward simple par programme ; points P1 | Modèle métier + UI |
| D05 | Moment de déduction / instances rewards | Déduction atomique à la consommation ; politique multiseuil à détailler | Ledger, redemption, tests |
| D06 | Conditions d'attribution d'un tampon | Action manuelle par employé autorisé ; définir plafonds anti-abus (par compte/jour/achat) | Règles, fraude |
| D07 | Champs clients et récupération de carte | Collecte minimale ; déterminer canal sûr de récupération (email/téléphone) et preuve de contrôle | Enrollment, DSAR, sécurité |
| D08 | Identité graphique / marque | Nom, logo, palette, typographie et textes à fournir/valider | UI, cartes Wallet |
| D09 | Comptes et accès Wallet | Ouvrir Apple Developer / Pass Type et Google Issuer ; vérifier certificat/approbation | Émission réelle, lancement |
| D10 | Mode pilote puis public | **VALIDÉ :** encaissement manuel aussi en public ; accès uniquement après validation admin (ou essai explicitement autorisé), avec contrôle d’accès et audit | Gates recette |
| D11 | Récompense et politique d'annulation | Règle en cas de correction après consommation, expiration et suspension | Comptabilité de fidélité |
| D12 | Obligations de données | Juridiction, bases légales, textes, rétention, délais DSAR, sous-traitants | Lancement public |

**Recommandation :** D01 (Maroc) et le principe de D02/D10 (paiement manuel) sont validés. Il reste à trancher D04, D05, D06 et D07 **avant la migration initiale**. Les détails D02 (procédure d’encaissement), D03, D09 et D12 peuvent être instruits en parallèle mais conditionnent le lancement public.

## 12. Lots de réalisation après validation de l'étape 1

| Lot | Livrable vérifiable | Prérequis |
|---|---|---|
| L0 — Gouvernance Codex | Repo privé, conventions, `AGENTS.md`, README, environnement, CI minimale | Présent cadrage validé |
| L1 — Identité, tenants et sites | Auth, rôles, tenant scopes, migrations, tests isolation | D01/D07 |
| L2 — Programme de tampons | Configuration versionnée, brouillon/publish, QR public | D04–D06 |
| L3 — Adhésion + carte web | Customer, consent, dédup, compte fidélité, récupération sécurisée | D07/D12 |
| L4 — Scanner, ledger, récompenses | Opération atomique, idempotence, consommations, corrections, tests races | D05/D06 |
| L5 — Dashboard + CRM + équipe | Dashboard, recherche, fiche, invitations, exports/droits minimalistes | L1–L4 |
| L6 — Wallet intégrés | Apple, Google, outbox, retries, vrais appareils, fallback | D08/D09 + L3/L4 |
| L7 — Plans et souscriptions manuelles | Entitlements, tarifs, demandes, preuve/registre de paiement, validation superadmin, renouvellement, grâce, pages publiques | D01–D03 |
| L8 — Sécurité/recette/déploiement | T01–T14 pertinents, restauration, audit, légaux, pilote puis lancement | Tous lots P0 |

**Dépendance essentielle :** les interfaces de scan et les opérations de récompense doivent se brancher sur le vrai moteur de ledger et les vraies permissions ; ne pas commencer le projet par une UI qui simule le solde côté client.

## 13. Gates de validation

**Gate A — Cadrage accepté :** approche MVP, Maroc et paiement manuel confirmés. Reste à approuver les règles de tampons, personas, D03–D07, règles de récompenses, langues et priorités ; aucune ambiguïté critique dans US-10/US-11.

**Gate B — Pilote fermé prêt :** flux P02–P07 complets ; tests T02, T03, T06, T07, T08, T11, T12 et T14 réussis ; wallets présentés uniquement aux testeurs lorsque les comptes l'exigent ; pas de données de production dans staging ; sauvegarde et récupération vérifiables.

**Gate C — Offre commerciale publique prête :** Gate B + T01 et T09 **adaptés au paiement manuel**, T04, T05, T10 et obligations juridiques/encaissement manuel/issuer réellement approuvées ; pages de tarifs et contrats exacts ; support minimum et supervision en place. T13 reste non bloquant car la géolocalisation est hors MVP.

## 14. Prochaine action concrète avec Codex (à ne pas lancer avant Gate A)

Après validation des décisions ouvertes, créer un répertoire `docs/product/` contenant ce PRD, un `MVP_SCOPE.md`, un `DECISIONS.md` avec chaque choix approuvé et un `ACCEPTANCE_TESTS.md` indexé par US/T. Ensuite seulement, demander à Codex de préparer **L0 : structure du monorepo, règles AGENTS.md, outillage qualité et CI minimale**, sans implémenter prématurément le métier.

---

### Traçabilité des choix

- **Référence PDF, pages 1–2 :** architecture modulaire ; flux d'inscription, flux de scan, multi-tenant.
- **Référence PDF, pages 2–3 :** modèle de données, ledger, API, idempotence.
- **Référence PDF, pages 3–5 :** Apple/Google Wallet, sécurité, RGPD, opérations et risques.
- **Référence Excel, « Écrans » :** S01–S26 et permissions, erreurs, états responsive.
- **Référence Excel, « Wireframes » :** constructeur, scanner, inscription, dashboard, fiche client, paiement.
- **Référence Excel, « Checklist E2E » :** T01–T14, tous initialement « À exécuter ».
