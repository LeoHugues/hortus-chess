<?php

namespace App\Native;

use Symfony\UX\Native\Attribute\AsNativeConfiguration;
use Symfony\UX\Native\Attribute\AsNativeConfigurationProvider;
use Symfony\UX\Native\Configuration\Configuration;
use Symfony\UX\Native\Configuration\Rule;

/**
 * The path configuration of the Hotwire Native apps: the pages that open as sheets (modals), the ones
 * that replace the screen, and pull-to-refresh where it makes sense (never on a board being played).
 */
#[AsNativeConfigurationProvider]
final class NativeConfiguration
{
    #[AsNativeConfiguration('/native/android_v1.json')]
    public function android(): Configuration
    {
        return $this->configuration();
    }

    #[AsNativeConfiguration('/native/ios_v1.json')]
    public function ios(): Configuration
    {
        return $this->configuration();
    }

    private function configuration(): Configuration
    {
        return new Configuration(
            settings: ['tabs' => [
                ['title' => 'Accueil', 'path' => '/'],
                ['title' => 'Problèmes', 'path' => '/problemes'],
                ['title' => 'Apprendre', 'path' => '/apprendre'],
                ['title' => 'Regarder', 'path' => '/regarder'],
                ['title' => 'Profil', 'path' => '/profil'],
            ]],
            rules: [
                new Rule(patterns: ['.*'], properties: ['context' => 'default', 'pull_to_refresh_enabled' => true]),
                new Rule(patterns: ['/nouveau$', '/modifier$', '/reglages$', '/comptes$'], properties: ['context' => 'modal', 'pull_to_refresh_enabled' => false]),
                new Rule(patterns: ['/jouer/bot/', '/jouer/en-ligne', '/problemes/', '/erreurs/entrainement', '/apprendre/', '/analyse', '/parties/\\d+', '/regarder/tv/'], properties: ['pull_to_refresh_enabled' => false]),
                new Rule(patterns: ['/connexion$', '/inscription$'], properties: ['context' => 'default', 'presentation' => 'replace_root']),
            ],
        );
    }
}
