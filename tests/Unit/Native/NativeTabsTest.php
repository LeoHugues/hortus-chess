<?php

namespace App\Tests\Unit\Native;

use App\Native\NativeConfiguration;
use App\Native\NativeTabs;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class NativeTabsTest extends TestCase
{
    #[DataProvider('userAgents')]
    public function testTheAppThatDrawsTheTabBarSaysSoInItsUserAgent(string $userAgent, bool $tabs): void
    {
        self::assertSame($tabs, NativeTabs::fromUserAgent($userAgent));
    }

    public static function userAgents(): iterable
    {
        yield 'the app with the tab bar' => ['HortusChess/1.0.200; Hotwire Native Android; Turbo Native Android; bridge-components: [haptics navigation tabs]; Mozilla/5.0', true];
        yield 'an older app' => ['HortusChess/1.0.181; Hotwire Native Android; Turbo Native Android; bridge-components: [haptics navigation]; Mozilla/5.0', false];
        yield 'a browser' => ['Mozilla/5.0 (Linux; Android 14) Chrome/131.0', false];
    }

    /** The screens where one plays leave the bar aside; the tabs' own pages and the lists keep it. */
    #[DataProvider('paths')]
    public function testTheTabBarStepsAsideOnTheScreensWhereOnePlays(string $path, bool $aside): void
    {
        $matches = array_filter(NativeConfiguration::SCREENS, static fn (string $screen): bool => 1 === preg_match('~'.$screen.'(\?.*)?$~', $path));

        self::assertSame($aside, [] !== $matches, $path);
    }

    /** Back from the theme leads to the settings: they are a screen of the pile, not a sheet that closes on the way. */
    public function testTheScreensThatLeadFurtherAreNotSheets(): void
    {
        $sheets = [];
        foreach ((new NativeConfiguration())->androidWithTabs()->rules as $rule) {
            if ('modal' === ($rule->properties['context'] ?? null)) {
                $sheets = [...$sheets, ...$rule->patterns];
            }
        }
        self::assertSame(['/nouveau$', '/modifier$'], $sheets);
    }

    public static function paths(): iterable
    {
        foreach (['/jouer/en-ligne/partie/AbCd1234', '/jouer/bot/gaspard', '/parties/12', '/analyse', '/analyse?pgn=1.e4',
            '/problemes/entrainement', '/problemes/du-jour', '/problemes/a-refaire', '/problemes/themes/fork', '/problemes/Ab12c',
            '/apprendre/lecon/la-fourchette', '/apprendre/ouverture/italienne', '/apprendre/finale/roi-dame', '/erreurs/entrainement',
            '/regarder/partie/AbCd1234?suivre=margot_k', '/regarder/tv/best', '/bienvenue',
            '/problemes/rush', '/problemes/rush?minutes=5', '/jouer/en-ligne/recherche?cadence=10%2B0', '/jouer/en-ligne/defi?pseudo=x', '/jouer/en-ligne/appel/12'] as $path) {
            yield $path => [$path, true];
        }
        foreach (['/', '/problemes', '/problemes/themes', '/problemes/tableau-de-bord', '/jouer', '/jouer?contre=ami',
            '/jouer/en-ligne/parties', '/parties', '/apprendre', '/profil', '/regarder', '/erreurs', '/notifications'] as $path) {
            yield $path => [$path, false];
        }
    }
}
