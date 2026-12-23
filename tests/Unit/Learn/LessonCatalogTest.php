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
