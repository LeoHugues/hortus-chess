<?php

/*
 * The JavaScript modules of the app (AssetMapper, no bundler).
 *
 * Third-party packages are downloaded into assets/vendor/ by `php bin/console importmap:install`.
 * Chessground and chess.js draw and referee the boards; Stockfish is not here: it runs in a
 * Web Worker served from public/engine/ (see assets/chess/infrastructure/StockfishEngine.ts).
 */
return [
    'app' => [
        'path' => './assets/app.js',
        'entrypoint' => true,
    ],
    '@symfony/stimulus-bundle' => [
        'path' => './vendor/symfony/stimulus-bundle/assets/dist/loader.js',
    ],
    // The list of our controllers, for assets/stimulus_bootstrap.js.
    '@symfony/stimulus-bundle/controllers' => [
        'path' => './vendor/symfony/stimulus-bundle/assets/dist/controllers.js',
    ],
    '@hotwired/stimulus' => [
        'version' => '3.2.2',
    ],
    '@hotwired/turbo' => [
        'version' => '8.0.23',
    ],
    '@hotwired/hotwire-native-bridge' => [
        'version' => '1.2.2',
    ],
    'chessground' => [
        'version' => '9.2.1',
    ],
    'chess.js' => [
        'version' => '1.4.0',
    ],
];
