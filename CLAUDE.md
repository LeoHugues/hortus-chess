# Hortus Chess

Application d'échecs en français : Symfony 7.4 + Hotwire (Turbo, Stimulus), TypeScript servi par AssetMapper
(sans bundler), Tailwind, SQLite. Le README décrit les fonctionnalités et l'architecture ;
`docs/direction-artistique.md` le thème ; `docs/deploiement.md` la production ; `docs/android.md` l'appli Android
(`android/`, Hotwire Native) ; `docs/iphone.md` l'appli web sur iPhone (écran d'accueil, Web Push).

## Façon de travailler

- **Jamais de commit direct sur `main`** : une branche, une pull request. La CI (`.github/workflows/ci.yml`)
  doit être verte avant la fusion.
- **Les mises en production sont groupées** (Coolify, https://chess.thesweetspotgame.cloud) : fusionner dans `main`
  ne met rien en ligne. La mise en ligne se lance à la main (*Actions* → *CI* → *Run workflow*), et seulement
  quand l'utilisateur la demande. `main` doit rester prêt à partir à tout moment.
- Une PR finie et verte attend son accord pour être fusionnée. Ce qui attend d'être mis en ligne :
  `scripts/pending-release.sh origin/main`.
- Messages de commit en français, sans ligne d'attribution (`Co-Authored-By`, « Generated with »).
- Interface, contenus et commentaires en français ; noms de code en anglais.

## Vérifier avant de pousser

```bash
php bin/phpunit          # PHP : unités et parcours de toutes les pages
npm test                 # TypeScript : domaine et contenus (vitest)
npm run typecheck
php bin/console lint:twig templates && php bin/console lint:container
```

En session cloud, `scripts/cloud-setup.sh` (hook SessionStart) installe PHP, Composer et les dépendances,
et compile le CSS et le TypeScript. Si un outil manque malgré tout, le dire plutôt que sauter les tests :
la CI les rejouera de toute façon.

## Base de données

- SQLite, en production sur un volume Coolify (`/app/var/data/data_prod.db`).
- Tout changement d'entité passe par une migration : `php bin/console make:migration`, puis relire le SQL.
  Les migrations sont jouées au démarrage du conteneur (`docker/prod/entrypoint.sh`).
- Les migrations sont écrites pour SQLite : ne pas en générer pour une autre base.
- Ne jamais écrire une migration qui supprime des données de joueurs sans l'avoir demandé.

## Production

- Image : `docker/prod/Dockerfile` (FrankenPHP). Toute nouvelle étape de compilation des assets
  (`tailwind:build`, `typescript:build`, `asset-map:compile`, `ux-native:dump`) doit y figurer.
- Variables d'environnement de production : dans Coolify, jamais dans un fichier versionné.
- Lichess : chaque joueur relie son propre compte (OAuth PKCE, `src/Lichess/LichessOAuth.php`) ;
  l'application n'a ni secret ni token à elle.
- Compte partagé du serveur (Pocket ID, OIDC client public avec PKCE, `src/Sso/SsoClient.php`) : bouton
  « Se connecter avec The Sweet Spot » quand `SSO_ISSUER` et `SSO_CLIENT_ID` sont définis. Ne jamais relier un
  compte existant par son adresse e-mail.
