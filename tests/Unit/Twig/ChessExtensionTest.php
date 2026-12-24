<?php

namespace App\Tests\Unit\Twig;

use App\Twig\ChessExtension;
use PHPUnit\Framework\TestCase;

final class ChessExtensionTest extends TestCase
{
    public function testNumbersAreWrittenTheFrenchWay(): void
    {
        self::assertSame("1\u{202F}642", ChessExtension::frenchNumber(1642));
        self::assertSame('87,5', ChessExtension::frenchNumber(87.5, 1));
    }

    public function testMovesUseFrenchLetters(): void
    {
        self::assertSame('Cxe5+', ChessExtension::frenchSan('Nxe5+'));
        self::assertSame('Dh5', ChessExtension::frenchSan('Qh5'));
        self::assertSame('O-O', ChessExtension::frenchSan('O-O'));
        self::assertSame('e8=D', ChessExtension::frenchSan('e8=Q'));
    }

    public function testTimeControls(): void
    {
        self::assertSame('10 + 5', ChessExtension::timeControl('600+5'));
        self::assertSame('3 min', ChessExtension::timeControl('180+0'));
        self::assertSame('3 min', ChessExtension::timeControl('180'));
        self::assertSame('3 jours par coup', ChessExtension::timeControl('1/259200'));
        self::assertSame('Sans pendule', ChessExtension::timeControl('-'));
    }

    public function testRelativeDates(): void
    {
        $now = new \DateTimeImmutable('2026-12-11 18:00');
        self::assertSame('il y a 5 min', ChessExtension::ago($now->modify('-5 minutes'), $now));
        self::assertSame('hier', ChessExtension::ago($now->modify('-30 hours'), $now));
        self::assertSame('2 mars', ChessExtension::ago(new \DateTimeImmutable('2026-03-02'), $now));
    }

    public function testTimeLeftToMove(): void
    {
        self::assertSame('2 j 5 h', ChessExtension::timeLeft(2 * 86400 + 5 * 3600 + 120));
        self::assertSame('3 j', ChessExtension::timeLeft(3 * 86400 + 59));
        self::assertSame('5 h', ChessExtension::timeLeft(5 * 3600 + 1800));
        self::assertSame('12 min', ChessExtension::timeLeft(12 * 60 + 30));
        self::assertSame('0 s', ChessExtension::timeLeft(-4));
    }

    /** Beside a board, to the minute: what formatDelay writes in the browser (tests/js/domain.test.ts). */
    public function testTimeLeftBesideABoard(): void
    {
        self::assertSame('2 j 4 h', ChessExtension::delay(190000));
        self::assertSame('3 j', ChessExtension::delay(3 * 86400 + 59));
        self::assertSame('5 h 07', ChessExtension::delay(5 * 3600 + 7 * 60));
        self::assertSame('5 h', ChessExtension::delay(5 * 3600 + 30));
        self::assertSame('43 min', ChessExtension::delay(43 * 60 + 59));
        self::assertSame('1 min', ChessExtension::delay(-4));
    }

    public function testAPositionIsLaidOnABoardFromEitherSide(): void
    {
        $fen = '4k3/8/8/8/8/8/4P3/R3K3 w Q - 0 1';
        self::assertSame([
            ['class' => 'black king', 'x' => 4, 'y' => 0],
            ['class' => 'white pawn', 'x' => 4, 'y' => 6],
            ['class' => 'white rook', 'x' => 0, 'y' => 7],
            ['class' => 'white king', 'x' => 4, 'y' => 7],
        ], ChessExtension::boardPieces($fen));
        self::assertSame(['class' => 'black king', 'x' => 3, 'y' => 7], ChessExtension::boardPieces($fen, 'black')[0]);
        self::assertSame(['x' => 0, 'y' => 7], ChessExtension::boardPlace('a1'));
        self::assertSame(['x' => 7, 'y' => 0], ChessExtension::boardPlace('a1', 'black'));
    }
}
