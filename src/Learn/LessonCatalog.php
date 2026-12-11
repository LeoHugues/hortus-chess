<?php

namespace App\Learn;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Yaml\Yaml;

/** The lessons and openings of the "Apprendre" tab, read from content/*.yaml. */
final class LessonCatalog
{
    /** @var list<array<string, mixed>>|null */
    private ?array $lessons = null;

    /** @var list<array<string, mixed>>|null */
    private ?array $openings = null;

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
}
