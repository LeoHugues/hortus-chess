# syntax=docker/dockerfile:1
# Image de PRODUCTION (Coolify) : FrankenPHP, comme Companero et The Sweet Spot.
# Données persistantes (volumes Coolify) :
#   /app/var/data      base SQLite (data_prod.db)
#   /app/var/backups   copies quotidiennes de la base (app:backup)
#   /app/var/sessions  sessions PHP
FROM dunglas/frankenphp:1-php8.4

# zstd et curl : pour importer la base de problèmes de Lichess depuis le terminal de Coolify.
RUN apt-get update \
    && apt-get install -y --no-install-recommends git unzip sqlite3 zstd curl libcap2-bin \
    && rm -rf /var/lib/apt/lists/* \
    && setcap -r /usr/local/bin/frankenphp || true

RUN install-php-extensions intl zip opcache apcu pdo_sqlite

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

ENV APP_ENV=prod \
    APP_DEBUG=0 \
    COMPOSER_ALLOW_SUPERUSER=1 \
    XDG_CONFIG_HOME=/config \
    XDG_DATA_HOME=/data

WORKDIR /app

COPY composer.json composer.lock symfony.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-progress --no-interaction

COPY . .
RUN rm -rf var vendor/bin/.phpunit \
    && composer dump-autoload --no-dev --optimize --classmap-authoritative \
    && php bin/console assets:install public --no-interaction \
    && php bin/console importmap:install --no-interaction \
    && php bin/console tailwind:build --minify --no-interaction \
    && php bin/console typescript:build --no-interaction \
    && php bin/console asset-map:compile --no-interaction \
    && php bin/console ux-native:dump --no-interaction \
    && rm -rf var \
    && mkdir -p var/cache var/log var/sessions var/data var/backups \
    && chown -R www-data:www-data /app/var /config /data

COPY docker/prod/php.ini /usr/local/etc/php/conf.d/zz-prod.ini
COPY docker/prod/Caddyfile /etc/frankenphp/Caddyfile
COPY --chmod=755 docker/prod/entrypoint.sh /usr/local/bin/app-entrypoint

USER www-data
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl -fsS -o /dev/null http://127.0.0.1:8080/connexion || exit 1

ENTRYPOINT ["app-entrypoint"]
CMD ["frankenphp", "run", "--config", "/etc/frankenphp/Caddyfile"]
