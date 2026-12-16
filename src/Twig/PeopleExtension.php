<?php

namespace App\Twig;

use App\Entity\User;
use App\Player\People;
use App\Player\Person;
use App\Player\Presence;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/** Who a page names (src/Player/People.php), to be drawn by templates/_ui/player.html.twig. */
final class PeopleExtension extends AbstractExtension
{
    public function __construct(
        private readonly People $people,
        private readonly Presence $presence,
    ) {
    }

    public function getFunctions(): array
    {
        return [
            // The opponent of a game kept here.
            new TwigFunction('opponent_of', $this->people->opponentOf(...)),
            // A player of Hortus, or a player as Lichess describes them (the « opponent » of a game under way…).
            // Those of these players here now (src/Player/Presence.php), without waiting for Lichess: what it said last.
            new TwigFunction('online_now', fn (array $players): array => $this->presence->online($players, ask: false)),
            new TwigFunction('person', fn (User|array|null $who): Person => $who instanceof User ? Person::of($who) : $this->people->ofLichess($who ?? [])),
        ];
    }
}
