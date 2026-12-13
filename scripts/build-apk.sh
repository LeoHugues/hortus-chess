#!/usr/bin/env bash
# Compiles the signed Android app: dist/hortus-chess.apk and its description dist/hortus-chess-apk.json
# (version, checksum), the two files of a GitHub release (see docs/android.md).
#
#   scripts/build-apk.sh                  # for production (https://chess.thesweetspotgame.cloud)
#   scripts/build-apk.sh http://192.168.1.20:8000   # for a server on the Wi-Fi (debug key, not to publish)
#
# The signing key stays out of the repository: HORTUS_KEYSTORE, HORTUS_KEYSTORE_PASSWORD (and
# HORTUS_KEY_ALIAS) in the environment, or in ~/.android/hortus-chess-release.properties.
# JAVA_HOME (JDK 17+) and ANDROID_HOME must point to a JDK and an Android SDK.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
server="${1:-}"
properties="$HOME/.android/hortus-chess-release.properties"

if [ -z "${HORTUS_KEYSTORE:-}" ] && [ -f "$properties" ]; then
    set -a
    # shellcheck disable=SC1090
    . "$properties"
    set +a
fi
if [ -z "$server" ] && [ -z "${HORTUS_KEYSTORE:-}" ]; then
    echo "Pas de clé de signature (HORTUS_KEYSTORE) : une version publiée doit toujours être signée avec la même." >&2
    exit 1
fi

# Without the Firebase project's file, the app builds but gets no notification: never for production.
if [ -z "$server" ] && [ ! -f "$root/android/app/google-services.json" ]; then
    echo "Pas de android/app/google-services.json : l'appli n'aurait pas de notifications (voir docs/android.md)." >&2
    exit 1
fi

# The version is the number of commits: every build installs over the previous one.
version_code=$(git -C "$root" rev-list --count HEAD)
args=(--no-daemon --console=plain assembleRelease "-PversionCode=$version_code")
[ -n "$server" ] && args+=("-PserverUrl=$server")

cd "$root/android"
case "$(uname -s)" in
    MINGW*|MSYS*|CYGWIN*) ./gradlew.bat "${args[@]}" ;;
    *) ./gradlew "${args[@]}" ;;
esac

mkdir -p "$root/dist"
cp app/build/outputs/apk/release/app-release.apk "$root/dist/hortus-chess.apk"

sha=$(sha256sum "$root/dist/hortus-chess.apk" | cut -d' ' -f1)
cat > "$root/dist/hortus-chess-apk.json" <<JSON
{
    "versionCode": $version_code,
    "versionName": "1.0.$version_code",
    "file": "hortus-chess.apk",
    "sha256": "$sha"
}
JSON

echo "APK prêt : dist/hortus-chess.apk (version 1.0.$version_code)"
