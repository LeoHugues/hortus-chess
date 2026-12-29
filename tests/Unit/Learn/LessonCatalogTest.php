<?php

namespace App\Tests\Unit\Learn;

use App\Entity\LessonProgress;
use App\Learn\LessonCatalog;
use App\Puzzle\PuzzleThemes;
use PHPUnit\Framework\TestCase;

final class LessonCatalogTest extends TestCase
{
    public function testTheNextLessonIsNeverOneAlreadyDone(): void
    {
        $catalog = $this->catalog();
        $slugs = array_column($catalog->lessons(), 'slug');
        self::assertSame($slugs[0], $catalog->lessonToDo([])['slug']);
        self::assertSame($slugs[1], $catalog->lessonToDo(['lesson:'.$slugs[0] => $this->progress(true)])['slug']);
        // One begun and left comes first.
        self::assertSame($slugs[4], $catalog->lessonToDo(['lesson:'.$slugs[0] => $this->progress(true), 'lesson:'.$slugs[4] => $this->progress(false)])['slug']);
        $all = array_fill_keys(array_map(static fn (string $s): string => 'lesson:'.$s, $slugs), $this->progress(true));
        self::assertNull($catalog->lessonToDo($all));
        self::assertContains($catalog->lessonAgain(new \DateTimeImmutable('2026-12-31'))['slug'], $slugs);
    }

    public function testEachLessonLeadsToPuzzlesOfItsMotif(): void
    {
        $lessons = $this->catalog()->lessons();
        self::assertSame(array_unique(array_column($lessons, 'slug')), array_column($lessons, 'slug'));
        foreach ($lessons as $lesson) {
            self::assertTrue(PuzzleThemes::exists($lesson['theme']), $lesson['slug']);
        }
    }

    public function testEachCoachTellsTheSameContentInTheirOwnWords(): void
    {
        $lesson = $this->catalog()->lesson('la-piece-en-prise');
        $michel = LessonCatalog::toldBy('michel', $lesson);
        $vera = LessonCatalog::toldBy('vera', $lesson);
        self::assertSame($lesson['steps'][1]['body'], $michel['steps'][1]['body']);
        self::assertSame($lesson['steps'][1]['vera'], array_intersect_key($vera['steps'][1], $lesson['steps'][1]['vera']));
        foreach ($lesson['steps'] as $i => $step) {
            // Neither page carries the words of the other.
            self::assertArrayNotHasKey('vera', $michel['steps'][$i]);
            self::assertArrayNotHasKey('vera', $vera['steps'][$i]);
            foreach (array_diff(array_keys($step), ['body', 'hint', 'success', 'vera']) as $fact) {
                self::assertSame($step[$fact], $vera['steps'][$i][$fact]);
            }
        }

        $opening = $this->catalog()->opening('petrov');
        $told = LessonCatalog::toldBy('vera', $opening);
        self::assertSame($opening['vera']['summary'], $told['summary']);
        // Still one reason for each move, in their order; what she has no words of her own for is said the same way.
        self::assertSame(array_keys($opening['moves']), array_keys($told['reasons']));
        self::assertSame($opening['vera']['reasons'][3], $told['reasons'][3]);
        self::assertSame($opening['reasons'][0], $told['reasons'][0]);
        self::assertSame(array_diff_key($opening, ['vera' => null]), LessonCatalog::toldBy('michel', $opening));

        $endgame = $this->catalog()->endgame('le-carre-du-pion');
        self::assertSame($endgame['vera']['hint'], LessonCatalog::toldBy('vera', $endgame)['hint']);
        self::assertSame($endgame['hint'], LessonCatalog::toldBy('michel', $endgame)['hint']);
    }

    private function catalog(): LessonCatalog
    {
        return new LessonCatalog(\dirname(__DIR__, 3).'/content');
    }

    private function progress(bool $completed): LessonProgress
    {
        $progress = self::createStub(LessonProgress::class);
        $progress->method('isCompleted')->willReturn($completed);

        return $progress;
    }
}
