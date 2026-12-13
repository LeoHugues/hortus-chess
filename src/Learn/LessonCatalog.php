<?php

namespace App\Learn;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Yaml\Yaml;

/** The lessons, openings and endgames of the "Apprendre" tab, read from content/*.yaml. */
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

    /** The lesson of the day: the same for everyone on a given day, in turn. */
    public function lessonOfTheDay(\DateTimeImmutable $day): array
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
