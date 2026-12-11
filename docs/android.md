# L’appli Android

Une coque [Hotwire Native](https://native.hotwired.dev/android/) (Kotlin, `android/`), sur le modèle de
Companero : elle affiche les pages de https://chess.thesweetspotgame.cloud avec une navigation native.
Côté Symfony, Symfony UX Native sert les règles de navigation (`/native/android_v1.json`,
`src/Native/NativeConfiguration.php`).

- **Vibrations** : le composant `haptics` (`HapticsComponent.kt`) reçoit les signaux des pages
  (`assets/chess/infrastructure/WebFeedback.ts` : coup, prise, échec, réussite, erreur, menus…) et les joue
  avec les vibrations du téléphone. Le réglage « Vibrations » du joueur s’applique dans la page.
- **Connexions** : les pages d’autorisation de Lichess (`lichess.org/oauth`) et du compte partagé
  (`id.thesweetspotgame.cloud`) s’ouvrent dans l’appli (`AuthActivity.kt`) et non dans un onglet de
  navigateur, qui n’aurait pas les cookies de la session : au retour vers Hortus Chess, l’appli reprend la
  main et termine la connexion.
- **Mises à jour** : l’appli lit `hortus-chess-apk.json` dans la dernière *release* GitHub du dépôt ; si la
  version est plus récente, elle la télécharge, vérifie sa somme SHA-256 et l’installe par-dessus
  (`Updater.kt`). La première fois, Android demande d’autoriser l’installation ; ensuite (Android 12+), les
  mises à jour s’installent seules quand on quitte l’appli.
- **Téléchargement** : https://github.com/LeoHugues/hortus-chess/releases/latest/download/hortus-chess.apk,
  aussi proposé dans le profil (ligne « Appli Android », masquée dans l’appli).

## La clé de signature

Toutes les versions doivent être signées avec **la même clé**, sinon Android refuse la mise à jour et il
faut désinstaller l’appli (en perdant ses données locales). La clé est hors du dépôt :

- `~/.android/hortus-chess-release.jks` (PKCS12, alias `hortus-chess`) ;
- `~/.android/hortus-chess-release.properties` : `HORTUS_KEYSTORE`, `HORTUS_KEYSTORE_PASSWORD`,
  `HORTUS_KEY_ALIAS`.

**Les sauvegarder ailleurs** (gestionnaire de mots de passe) : sans eux, plus de mise à jour possible.

## Compiler et publier

Il faut un JDK 17+ et le SDK Android (plateforme 36, build-tools 35) : ceux de Companero conviennent
(`D:\Projects\companero\.tools`, voir son `scripts/dev.ps1`).

```bash
export JAVA_HOME=D:/Projects/companero/.tools/jdk ANDROID_HOME=D:/Projects/companero/.tools/android-sdk
export GRADLE_USER_HOME=D:/Projects/companero/.tools/gradle-home
scripts/build-apk.sh                         # dist/hortus-chess.apk et dist/hortus-chess-apk.json
gh release create android-1.0.<version> dist/hortus-chess.apk dist/hortus-chess-apk.json \
  --title "Appli Android 1.0.<version>" --notes "…"
```

La version est le nombre de commits (`git rev-list --count HEAD`) : une compilation plus récente s’installe
toujours par-dessus. Les deux fichiers doivent être dans la même *release*, et c’est la plus récente qui
compte (`releases/latest`).

Pour essayer avec un serveur sur le Wi-Fi : `scripts/build-apk.sh http://<IP du PC>:8000` (clé de
débogage, à ne pas publier).
