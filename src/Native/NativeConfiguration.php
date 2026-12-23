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
 *
 * The app with the native tab bar (android/…/MainActivity.kt) reads android_v2.json: it also says on which
 * screens the bar steps aside (`tab_bar: hidden`), the ones where one plays (a board on the whole screen) and the
 * welcome. Older builds keep android_v1.json, unchanged.
 */
#[AsNativeConfigurationProvider]
final class NativeConfiguration
{
    /**
     * The screens without the tab bar: the pages with `is-screen` (a game, a puzzle, a lesson, an analysis, a game
     * watched), the rush, the waits for an opponent (behind another tab, the game would start unseen) and
     * the welcome. Matched against the path, with or without a query.
     */
    public const SCREENS = [
        '/analyse',
        '/parties/\d+',
        '/apprendre/(lecon|ouverture|finale)/[^/?]+',
        '/erreurs/entrainement',
        '/jouer/en-ligne/partie/[A-Za-z0-9]+',
        '/jouer/bot/[a-z]+',
        '/problemes/(entrainement|du-jour|a-refaire)',
        '/problemes/themes/[A-Za-z0-9]+',
        '/problemes/(?!themes(\?|$))[A-Za-z0-9]{5,8}',
        '/problemes/rush',
        '/jouer/en-ligne/(recherche|defi|appel/\d+)',
        '/regarder/(partie|tv)/[^/?]+',
        '/bienvenue',
    ];

    #[AsNativeConfiguration('/native/android_v1.json')]
    public function android(): Configuration
    {
        return new Configuration(
            settings: ['tabs' => [
                ['title' => 'Accueil', 'path' => '/'],
                ['title' => 'Entraînement', 'path' => '/problemes'],
                ['title' => 'Apprendre', 'path' => '/apprendre'],
                ['title' => 'Regarder', 'path' => '/regarder'],
                ['title' => 'Profil', 'path' => '/profil'],
            ]],
            rules: $this->rules(),
        );
    }

    #[AsNativeConfiguration('/native/android_v2.json')]
    public function androidWithTabs(): Configuration
    {
        return new Configuration(rules: [
            ...$this->rules(withTabs: true),
            new Rule(patterns: array_map(static fn (string $screen): string => $screen.'(\?.*)?$', self::SCREENS), properties: ['tab_bar' => 'hidden']),
        ]);
    }

    #[AsNativeConfiguration('/native/ios_v1.json')]
    public function ios(): Configuration
    {
        return $this->android();
    }

    /**
     * Without tabs, the sign-in page takes the place of every screen, so that back cannot lead to a page of the player
     * who left. The app with tabs starts every tab afresh itself when the player changes (MainActivity): for it, the
     * sign-in page is an ordinary screen, and back from it comes back to the welcome page.
     *
     * The settings and the linked accounts are ordinary screens for it too: they lead further (the theme, Lichess's
     * page), and a sheet closes when it does, so that back from there skipped them.
     *
     * @return list<Rule>
     */
    private function rules(bool $withTabs = false): array
    {
        return [
            new Rule(patterns: ['.*'], properties: ['context' => 'default', 'pull_to_refresh_enabled' => false]),
            new Rule(patterns: ['/nouveau$', '/modifier$', ...($withTabs ? [] : ['/reglages$', '/comptes$'])], properties: ['context' => 'modal']),
            ...($withTabs ? [] : [new Rule(patterns: ['/connexion$'], properties: ['context' => 'default', 'presentation' => 'replace_root'])]),
        ];
    }
}
