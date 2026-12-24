<?php

namespace App\Tests\Unit\Training;

use App\Entity\TrainingSession;
use App\Entity\User;
use App\Training\Motifs;
use App\Training\SessionComposer;
use PHPUnit\Framework\TestCase;

/** « Ta séance »: its steps in order, what they are said to be, and the motifs it draws from. */
final class TrainingSessionTest extends TestCase
{
    public function testTheStepsAreDoneInOrderAndNotedOnce(): void
    {
        $session = new TrainingSession(self::createStub(User::class), [['kind' => 'mistake', 'mistake' => 4], ['kind' => 'motif', 'theme' => 'pin'], ['kind' => 'challenge']]);
        self::assertSame(0, $session->current());
        self::assertTrue($session->note(0, TrainingSession::CLEAN, 5));
        self::assertFalse($session->note(0, TrainingSession::MISSED), 'the first result stays');
        self::assertSame(1, $session->current());
        self::assertFalse($session->finish());
        $session->note(1, TrainingSession::MISSED);
        $session->note(2, TrainingSession::SKIPPED);
        self::assertNull($session->current());
        self::assertTrue($session->finish());
        self::assertFalse($session->finish(), 'it ends once');
        // What could not be served is not counted against the player.
        self::assertSame(2, $session->count());
        self::assertSame(1, $session->count(TrainingSession::CLEAN));
        self::assertSame(5, $session->xp());
    }

    public function testItSaysWhatItIsMadeOf(): void
    {
        $steps = [
            ['kind' => 'mistake', 'mistake' => 1], ['kind' => 'mistake', 'mistake' => 2], ['kind' => 'replay', 'puzzle' => 'jmoKJ'],
            ['kind' => 'motif', 'theme' => 'skewer'], ['kind' => 'motif', 'theme' => 'skewer'], ['kind' => 'motif', 'theme' => 'pin'], ['kind' => 'challenge'],
        ];
        self::assertSame(['2 de tes parties', '1 à refaire', '2 enfilades', '1 clouage', '1 défi'], array_column(SessionComposer::parts($steps), 'label'));
        self::assertSame(5, SessionComposer::minutes($steps));
    }

    public function testTheMotifsMissedInOnesGamesThenTheWeakestComeFirst(): void
    {
        $stats = [
            'fork' => ['nb' => 10, 'firstWins' => 9, 'performance' => 1700],
            'pin' => ['nb' => 10, 'firstWins' => 2, 'performance' => 1300],
            // Two puzzles say nothing.
            'deflection' => ['nb' => 2, 'firstWins' => 0, 'performance' => 900],
        ];
        $motifs = Motifs::rank($stats, ['skewer' => 3, 'fork' => 1]);
        self::assertSame(['skewer', 'pin', 'fork', 'hangingPiece'], \array_slice(array_column($motifs, 'theme'), 0, 4));
        self::assertSame([null, 1, 5], \array_slice(array_column($motifs, 'strength'), 0, 3));
        self::assertCount(\count(Motifs::TRAINED), $motifs);
    }
}
