<?php

namespace App\Entity;

use App\Enum\GameSource;
use App\Repository\GameHistoryRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * How much of a player's games on a site is here: every one played between these two dates. Moved forward by
 * each import, and back a month at a time until a year is known (App\Import\GameImporter): the figures of the
 * profile can then say since when they count.
 */
#[ORM\Entity(repositoryClass: GameHistoryRepository::class)]
#[ORM\UniqueConstraint(name: 'game_history_site', columns: ['player_id', 'source'])]
class GameHistory
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(name: 'player_id', nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\Column(enumType: GameSource::class)]
    private GameSource $source;

    /** The name on the site these games are of: another one linked since, all is to be read again. */
    #[ORM\Column(length: 30)]
    private string $account;

    #[ORM\Column]
    private \DateTimeImmutable $knownFrom;

    #[ORM\Column]
    private \DateTimeImmutable $knownTo;

    public function __construct(User $player, GameSource $source, string $account, \DateTimeImmutable $from, \DateTimeImmutable $to)
    {
        $this->player = $player;
        $this->source = $source;
        $this->restart($account, $from, $to);
    }

    public function restart(string $account, \DateTimeImmutable $from, \DateTimeImmutable $to): void
    {
        $this->account = $account;
        $this->knownFrom = $from;
        $this->knownTo = $to;
    }

    public function isOf(string $account): bool
    {
        return 0 === strcasecmp($this->account, $account);
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    public function getSource(): GameSource
    {
        return $this->source;
    }

    public function getKnownFrom(): \DateTimeImmutable
    {
        return $this->knownFrom;
    }

    public function getKnownTo(): \DateTimeImmutable
    {
        return $this->knownTo;
    }

    public function reachBackTo(\DateTimeImmutable $from): void
    {
        $this->knownFrom = $from;
    }
}
