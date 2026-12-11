#!/bin/bash
# Prépare une session Claude Code dans le cloud (claude.ai/code) : PHP, Composer, dépendances,
# CSS et TypeScript compilés, pour pouvoir lancer les tests. Ne fait rien sur un poste local.
# Appelé par le hook SessionStart de .claude/settings.json.
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
set -u
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/..}"

log() { echo "[cloud-setup] $*" >&2; }
sudo_() { if [ "$(id -u)" = 0 ]; then "$@"; else sudo "$@"; fi; }

if ! command -v php >/dev/null || ! php -m | grep -qi pdo_sqlite || ! php -m | grep -qi '^intl$'; then
    log "installation de PHP"
    sudo_ apt-get update -qq >/dev/null 2>&1
    sudo_ env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq php-cli php-sqlite3 php-intl php-mbstring php-xml php-curl php-zip unzip >/dev/null 2>&1 \
        || log "PHP n'a pas pu être installé : les tests PHP ne tourneront pas"
fi

if command -v php >/dev/null && ! command -v composer >/dev/null; then
    log "installation de Composer"
    curl -fsSL https://getcomposer.org/installer -o /tmp/composer-setup.php \
        && sudo_ php /tmp/composer-setup.php --quiet --install-dir=/usr/local/bin --filename=composer \
        || log "Composer n'a pas pu être installé"
fi

if command -v composer >/dev/null; then
    log "dépendances PHP"
    composer install --no-interaction --no-progress --quiet \
        && php bin/console importmap:install --quiet \
        && php bin/console tailwind:build --quiet \
        && php bin/console typescript:build --quiet \
        || log "préparation PHP incomplète"
fi

if command -v npm >/dev/null; then
    log "dépendances JavaScript"
    npm ci --silent --no-audit --no-fund || log "npm ci a échoué"
fi

log "prête"
exit 0
