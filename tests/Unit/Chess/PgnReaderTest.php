<?php

namespace App\Tests\Unit\Chess;

use App\Chess\PgnReader;
use PHPUnit\Framework\TestCase;

final class PgnReaderTest extends TestCase
{
    public function testItReadsTagsAndTheMainLineOnly(): void
    {
        $pgn = <<<'PGN'
            [Event "Rated blitz game"]
            [White "Margot_d4"]
            [Black "Nuit_Blanche"]
            [Result "0-1"]
            [ECO "C50"]

            1. e4 { [%clk 0:03:00] } 1... e5 2. Nf3 Nc6 (2... d6 3. d4 (3. Bc4)) 3. Bc4 $1 Bc5!? 4. O-O Nf6 5. d3?? d6 ; a quiet move
            6. Bg5 h6 7. Bxf6 Qxf6 8. Nc3 O-O-O 9. Nd5 Qg6 10. Qe2 Bg4 11. h3 Bxf3 12. Qxf3 Nd4 13. Qg3 Qxg3 14. fxg3 Ne2+ 0-1
            PGN;

        $read = PgnReader::read($pgn);

        self::assertSame('Margot_d4', $read['tags']['White']);
        self::assertSame('C50', $read['tags']['ECO']);
        self::assertCount(28, $read['moves']);
        self::assertSame(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'], \array_slice($read['moves'], 0, 6));
        self::assertSame('Ne2+', $read['moves'][27]);
        self::assertContains('O-O-O', $read['moves']);
    }
}
