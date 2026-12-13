#!/bin/sh
# Démarrage du conteneur de production : cache, migrations, puis FrankenPHP.
set -e
cd /app

mkdir -p var/cache var/log var/sessions var/data var/backups

php bin/console cache:clear --no-interaction
php bin/console doctrine:migrations:migrate --no-interaction --allow-no-migration

exec "$@"
