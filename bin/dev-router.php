<?php

// The router of PHP's built-in server (symfony serve does the same): php -S 127.0.0.1:8000 -t public bin/dev-router.php
// Static files are served as they are (the engine's .wasm with its MIME type); the rest goes to Symfony.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$file = __DIR__.'/../public'.$path;
if ('/' !== $path && is_file($file)) {
    if (str_ends_with($path, '.wasm')) {
        header('Content-Type: application/wasm');
        readfile($file);

        return true;
    }

    return false;
}
$_SERVER['SCRIPT_FILENAME'] = __DIR__.'/../public/index.php';
require __DIR__.'/../public/index.php';
