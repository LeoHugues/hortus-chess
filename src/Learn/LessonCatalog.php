<?php

namespace App\Learn;

use App\Entity\LessonProgress;
use App\Settings\Settings;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Yaml\Yaml;

/**
 * The lessons, openings and endgames of the "Apprendre" tab, read from content/*.yaml. The words are Michel's; those of
 * another coach are beside them, under their name (toldBy).
 */
final class LessonCatalog
{
    /** @var list<array<string, mixed>>|null */
    private ?array $lessons = null;

    /** @var list<array<string, mixed>>|null */
    private ?array $openings = null;

    /** @var list<array<string, mixed>>|null */
    private ?array $endgameChapters = null;

    public function __construct(
        #[Autowire('%kernel.project_dir%/content')]
        private readonly string $contentDir,
    ) {
    }

    /**
     * A lesson, an opening or an endgame in the words of [$coach]: what the file says under their name takes the place
     * of Michel's words, step by step in a lesson, move by move in an opening. The rest is the same for everyone.
     *
     * @param array<string, mixed> $content
     *
     * @return array<string, mixed>
     */
    public static function toldBy(string $coach, array $content): array
    {
        $told = array_diff_key(array_replace_recursive($content, $content[$coach] ?? []), Settings::COACHES);
        if (isset($told['steps'])) {
            $told['steps'] = array_map(static fn (array $step): array => self::toldBy($coach, $step), $told['steps']);
        }

        return $told;
    }

    /** @return list<array<string, mixed>> */
    public function lessons(): array
    {
        return $this->lessons ??= Yaml::parseFile($this->contentDir.'/lessons.yaml');
    }

    /** @return array<string, mixed>|null */
    public function lesson(string $slug): ?array
    {
        foreach ($this->lessons() as $lesson) {
            if ($lesson['slug'] === $slug) {
                return $lesson;
            }
        }

        return null;
    }

    /**
     * The lesson to do now: the one begun and left, else the first not done, in their order. Null once all are done.
     *
     * @param array<string, LessonProgress> $progress LessonProgressRepository::bySlug
     *
     * @return array<string, mixed>|null
     */
    public function lessonToDo(array $progress): ?array
    {
        $left = array_values(array_filter($this->lessons(), static fn (array $l): bool => !($progress['lesson:'.$l['slug']] ?? null)?->isCompleted()));

        return array_find($left, static fn (array $l): bool => isset($progress['lesson:'.$l['slug']])) ?? $left[0] ?? null;
    }

    /** Once all are done, one to go over again: another each day, in turn. */
    public function lessonAgain(\DateTimeImmutable $day): array
    {
        $lessons = $this->lessons();

        return $lessons[(int) $day->format('z') % \count($lessons)];
    }

    /** @return list<array<string, mixed>> */
    public function openings(?string $color = null): array
    {
        $this->openings ??= Yaml::parseFile($this->contentDir.'/openings.yaml');

        return null === $color ? $this->openings : array_values(array_filter($this->openings, static fn (array $o) => $o['color'] === $color));
    }

    /** @return array<string, mixed>|null */
    public function opening(string $slug): ?array
    {
        foreach ($this->openings() as $opening) {
            if ($opening['slug'] === $slug) {
                return $opening;
            }
        }

        return null;
    }

    /**
     * The endgames by chapter: each chapter has its title, its Lichess puzzle theme and its endgames.
     *
     * @return list<array<string, mixed>>
     */
    public function endgameChapters(): array
    {
        return $this->endgameChapters ??= Yaml::parseFile($this->contentDir.'/endgames.yaml');
    }

    /**
     * Every endgame in order, each with its chapter's title and theme.
     *
     * @return list<array<string, mixed>>
     */
    public function endgames(): array
    {
        $endgames = [];
        foreach ($this->endgameChapters() as $chapter) {
            foreach ($chapter['endgames'] as $endgame) {
                $endgames[] = $endgame + ['chapter' => $chapter['chapter'], 'theme' => $chapter['theme']];
            }
        }

        return $endgames;
    }

    /** @return array<string, mixed>|null */
    public function endgame(string $slug): ?array
    {
        foreach ($this->endgames() as $endgame) {
            if ($endgame['slug'] === $slug) {
                return $endgame;
            }
        }

        return null;
    }

    /** @return array<string, mixed>|null the endgame after this one, in the chapters' order */
    public function nextEndgame(string $slug): ?array
    {
        $endgames = $this->endgames();
        foreach ($endgames as $i => $endgame) {
            if ($endgame['slug'] === $slug) {
                return $endgames[$i + 1] ?? null;
            }
        }

        return null;
    }
}
