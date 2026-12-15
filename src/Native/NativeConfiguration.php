<?php

namespace App\Native;

use Symfony\UX\Native\Attribute\AsNativeConfiguration;
use Symfony\UX\Native\Attribute\AsNativeConfigurationProvider;
use Symfony\UX\Native\Configuration\Configuration;
use Symfony\UX\Native\Configuration\Rule;

/**
 * The path configuration of the Hotwire Native apps: the pages that open as sheets (modals), the ones
 * that replace the screen. Android's own pull-to-refresh is off everywhere: the pages draw theirs, the same on
 * an iPhone (assets/chess/ui/PullToRefresh.ts).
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
                ['title' => 'Entraînement', 'path' => '/problemes'],
                ['title' => 'Apprendre', 'path' => '/apprendre'],
                ['title' => 'Regarder', 'path' => '/regarder'],
                ['title' => 'Profil', 'path' => '/profil'],
            ]],
            rules: [
                new Rule(patterns: ['.*'], properties: ['context' => 'default', 'pull_to_refresh_enabled' => false]),
                new Rule(patterns: ['/nouveau$', '/modifier$', '/reglages$', '/comptes$'], properties: ['context' => 'modal']),
                new Rule(patterns: ['/connexion$'], properties: ['context' => 'default', 'presentation' => 'replace_root']),
            ],
        );
    }
}
