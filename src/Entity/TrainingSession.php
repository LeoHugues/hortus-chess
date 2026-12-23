<?php

namespace App\Entity;

use App\Repository\TrainingSessionRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * « Ta séance »: ten positions or so, chosen for the player (App\Training\SessionComposer), done one after the
 * other, with a review at the end. Each step keeps what it was and how it went: nothing else remembers it.
 *
 * @phpstan-type Step array{kind: string, mistake?: int, puzzle?: string, theme?: string, result?: string, xp?: int}
 */
#[ORM\Entity(repositoryClass: TrainingSessionRepository::class)]
#[ORM\Index(name: 'training_session_player', columns: ['player_id', 'started_at'])]
class TrainingSession
{
    /** Where a step comes from: a mistake of one's own games, a puzzle missed lately, a weak motif, a harder one to end. */
    public const MISTAKE = 'mistake';
    public const REPLAY = 'replay';
    public const MOTIF = 'motif';
    public const CHALLENGE = 'challenge';

    /** How a step went: found alone, found with help, missed; or left out (it could not be served any more). */
    public const CLEAN = 'clean';
    public const HELPED = 'helped';
    public const MISSED = 'missed';
    public const SKIPPED = 'skipped';

    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'player_id', nullable: false, onDelete: 'CASCADE')]
    private User $player;

    /** @var list<Step> */
    #[ORM\Column]
    private array $steps;

    #[ORM\Column]
    private \DateTimeImmutable $startedAt;

    #[ORM\Column(nullable: true)]
    private ?\DateTimeImmutable $finishedAt = null;

    /** @param list<Step> $steps */
    public function __construct(User $player, array $steps, ?\DateTimeImmutable $startedAt = null)
    {
        $this->player = $player;
        $this->steps = array_values($steps);
        $this->startedAt = $startedAt ?? new \DateTimeImmutable();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    /** @return list<Step> */
    public function getSteps(): array
    {
        return $this->steps;
    }

    public function getStartedAt(): \DateTimeImmutable
    {
        return $this->startedAt;
    }

    public function getFinishedAt(): ?\DateTimeImmutable
    {
        return $this->finishedAt;
    }

    /** The first step still to do; null once they are all done. */
    public function current(): ?int
    {
        foreach ($this->steps as $i => $step) {
            if (!isset($step['result'])) {
                return $i;
            }
        }

        return null;
    }

    /** The puzzle Lichess chose for a step: the same one again if the page is opened again. */
    public function choose(int $index, string $puzzle): void
    {
        if (isset($this->steps[$index])) {
            $this->steps[$index]['puzzle'] = $puzzle;
        }
    }

    /** How a step went, the first time only. */
    public function note(int $index, string $result, int $xp = 0): bool
    {
        if (!isset($this->steps[$index]) || isset($this->steps[$index]['result'])) {
            return false;
        }
        $this->steps[$index]['result'] = $result;
        $this->steps[$index]['xp'] = $xp;

        return true;
    }

    /** @return bool whether it has just ended */
    public function finish(?\DateTimeImmutable $now = null): bool
    {
        if (null !== $this->finishedAt || null !== $this->current()) {
            return false;
        }
        $this->finishedAt = $now ?? new \DateTimeImmutable();

        return true;
    }

    public function count(?string $result = null): int
    {
        return \count(array_filter($this->steps, static fn (array $s): bool => null === $result
            ? self::SKIPPED !== ($s['result'] ?? null)
            : $result === ($s['result'] ?? null)));
    }

    public function xp(): int
    {
        return array_sum(array_map(static fn (array $s): int => $s['xp'] ?? 0, $this->steps));
    }
}
