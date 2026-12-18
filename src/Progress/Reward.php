<?php

namespace App\Progress;

/**
 * What an action brought the player: shown in the celebration after a puzzle, a game or a lesson.
 */
final class Reward
{
    /** @var list<Badge> */
    public array $badges = [];

    /** Where the player stands after it: the gauge of the page fills to it (null when nothing was granted). */
    public ?Level $level = null;

    public function __construct(
        public int $xp = 0,
        public ?int $levelReached = null,
        public ?int $streak = null,
    ) {
    }

    public function merge(self $other): self
    {
        $this->xp += $other->xp;
        $this->levelReached = $other->levelReached ?? $this->levelReached;
        $this->streak = $other->streak ?? $this->streak;
        $this->badges = [...$this->badges, ...$other->badges];
        $this->level = $other->level ?? $this->level;

        return $this;
    }

    /** @return array<string, mixed> for the JSON answers of the pages that play in the browser */
    public function toArray(): array
    {
        return [
            'xp' => $this->xp,
            'levelReached' => $this->levelReached,
            'streak' => $this->streak,
            'level' => $this->level ? ['number' => $this->level->number, 'into' => $this->level->xpIntoLevel(), 'need' => $this->level->xpForLevel()] : null,
            'badges' => array_map(static fn (Badge $b) => ['code' => $b->value, 'title' => $b->title(), 'description' => $b->description(), 'piece' => $b->piece(), 'tone' => $b->tone()], $this->badges),
        ];
    }
}
