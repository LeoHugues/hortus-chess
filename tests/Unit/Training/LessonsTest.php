<?php

namespace App\Tests\Unit\Training;

use App\Entity\Game;
use App\Entity\Mistake;
use App\Entity\User;
use App\Training\Lessons;
use PHPUnit\Framework\TestCase;

/** The list of « Mes erreurs »: what teaches the same thing together, what comes back the most first. */
final class LessonsTest extends TestCase
{
    public function testWhatComesBackTheMostIsFirstAndWhatIsAloneLast(): void
    {
        self::assertSame(
            ['Menaces pas vues' => ['b', 'd', 'g'], 'Prises manquées' => ['a', 'e'], '' => ['c', 'f', 'h']],
            // Two ways to miss a capture are one thing to work on. What has no name, or cannot be told, is with those alone of their kind.
            $this->sorted(['a' => 'chance:loose', 'b' => 'threat', 'c' => 'king', 'd' => 'threat', 'e' => 'chance:counted', 'f' => null, 'g' => 'threat', 'h' => 'subtle']),
        );
    }

    public function testNothingComesBack(): void
    {
        self::assertSame(['' => ['a', 'b', 'c']], $this->sorted(['a' => 'king', 'b' => null, 'c' => null]));
        self::assertSame(['Menaces pas vues' => ['a', 'b']], $this->sorted(['a' => 'threat', 'b' => 'threat']));
        self::assertSame([], $this->sorted([]));
    }

    public function testOnlyWhatACoachSaysIsKept(): void
    {
        foreach (['threat', 'chance:fork', 'passer', 'subtle'] as $lesson) {
            self::assertTrue(Lessons::exists($lesson), $lesson);
        }
        foreach (['<script>', '', 'fork ', 'chance:', 'chance:castles', null, 3, ['threat']] as $other) {
            self::assertFalse(Lessons::exists($other), var_export($other, true));
        }
        self::assertSame(['Menace pas vue', null, null], [Lessons::name('threat'), Lessons::name('subtle'), Lessons::name(null)]);
    }

    /**
     * @param array<string, string|null> $lessons the move played => what it teaches
     *
     * @return array<string, list<string>> the title of each group => its moves
     */
    private function sorted(array $lessons): array
    {
        $mistakes = [];
        foreach ($lessons as $played => $lesson) {
            $mistakes[] = (new Mistake(self::createStub(User::class), self::createStub(Game::class), 12, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', $played, 'e2e4', 'mistake', 12.0))->setLesson($lesson);
        }
        $groups = Lessons::sort($mistakes);

        return array_combine(
            array_map(static fn (array $group): string => $group['name'] ?? '', $groups),
            array_map(static fn (array $group): array => array_map(static fn (Mistake $mistake): string => $mistake->getPlayed(), $group['mistakes']), $groups),
        );
    }
}
