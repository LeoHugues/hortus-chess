<?php

namespace App\Tests\Unit\Settings;

use App\Entity\User;
use App\Settings\Settings;
use PHPUnit\Framework\TestCase;

final class SettingsTest extends TestCase
{
    public function testUnknownValuesFallBackToTheDefaults(): void
    {
        $settings = Settings::sanitize(['board' => 'inconnu', 'pieces' => '../x', 'table' => 'nulle-part', 'sound' => '0']);
        self::assertSame('hortus', $settings['board']);
        self::assertSame('hortus', $settings['pieces']);
        self::assertSame('hortus', $settings['table']);
        self::assertFalse($settings['sound']);
    }

    public function testANewTableBringsItsBoardAndPieces(): void
    {
        $previous = Settings::sanitize([]);
        $settings = Settings::applyChange($previous, ['table' => 'club', 'board' => 'noyer', 'pieces' => 'cburnett']);
        self::assertSame('club', $settings['table']);
        self::assertSame('tournoi', $settings['board']);
        self::assertSame('merida', $settings['pieces']);
    }

    public function testABoardOfOnesOwnMakesTheTableMadeToMeasure(): void
    {
        $previous = Settings::sanitize([]);
        $settings = Settings::applyChange($previous, ['table' => 'hortus', 'board' => 'ardoise', 'pieces' => 'hortus']);
        self::assertSame(Settings::CUSTOM_TABLE, $settings['table']);
        self::assertSame('ardoise', $settings['board']);
    }

    public function testChoosingATablesBoardAndPiecesFindsTheTableAgain(): void
    {
        $previous = Settings::sanitize(['table' => Settings::CUSTOM_TABLE, 'board' => 'ardoise']);
        $settings = Settings::applyChange($previous, ['table' => Settings::CUSTOM_TABLE, 'board' => 'marbre', 'pieces' => 'mpchess']);
        self::assertSame('palais', $settings['table']);
    }

    public function testTheCoachChosenSpeaks(): void
    {
        $player = (new User())->setSettings(['coach' => 'vera']);
        self::assertSame('Et maintenant ?', Settings::speaker($player)('On reprend ?', 'Et maintenant ?'));
        self::assertSame('ta coach', Settings::coachOf($player)['role']);
        // Michel for a visitor, for a player who chose nothing, and for a choice that is not one.
        foreach ([null, new User(), (new User())->setSettings(['coach' => 'personne'])] as $other) {
            self::assertSame('On reprend ?', Settings::speaker($other)('On reprend ?', 'Et maintenant ?'));
            self::assertSame('ton coach', Settings::coachOf($other)['role']);
        }
    }

    public function testEveryTableUsesAKnownBoardAndPieces(): void
    {
        foreach (Settings::TABLES as $table) {
            self::assertArrayHasKey($table['board'], Settings::BOARDS);
            self::assertArrayHasKey($table['pieces'], Settings::PIECES);
            foreach (['wK', 'bN'] as $code) {
                self::assertFileExists(__DIR__.'/../../../public/pieces/'.$table['pieces'].'/'.$code.'.svg');
            }
        }
    }
}
