# Conventions du dépôt

- Utiliser TypeScript strict. Nommer les fichiers selon le domaine ou la responsabilité qu'ils portent. Garder les contrôleurs HTTP minces et les politiques métier dans l'API. Réserver `packages/shared` aux contrats indépendants des frameworks.
- Isoler les futurs domaines en modules. Toute opération sur des données tenant résout le contexte depuis un identifiant de confiance côté serveur. Filtrer systématiquement lectures, mutations, listes, exports et tâches par tenant et, si applicable, par établissement. Refuser par défaut. Un identifiant fourni par le client ne confère aucun droit.
- Ajouter des migrations versionnées et rétrocompatibles après validation du schéma. Tester le chemin depuis une base vierge et une version antérieure. Documenter la stratégie de retour arrière ou de restauration et tester les contraintes tenant.
- Tester les fonctions métier, les contrats HTTP et, dès leur introduction, l'isolation tenant/site, les refus d'accès, l'idempotence et la concurrence. Exécuter `pnpm verify` localement.
- Consulter `docs/product` avant d'implémenter un ticket. Expliciter tout arbitrage produit et demander sa validation avant de le coder. Les propositions du document 02 gardent leur statut. Les migrations métier attendent D04 à D07 et D11.
- Garder les secrets dans l'environnement local. Maintenir les abonnements du MVP à règlement manuel validé par le superadmin. Les actions Git distantes et L0-06 attendent la décision explicite de publication.
