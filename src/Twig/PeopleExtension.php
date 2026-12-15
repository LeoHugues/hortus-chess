<?php

namespace App\Twig;

use App\Entity\User;
use App\Player\People;
use App\Player\Person;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

/** Who a page names (src/Player/People.php), to be drawn by templates/_ui/player.html.twig. */
final class PeopleExtension extends AbstractExtension
{
    public function __construct(private readonly People $people)
    {
    }

    public function getFunctions(): array
    {
        return [
            // The opponent of a game kept here.
            new TwigFunction('opponent_of', $this->people->opponentOf(...)),
            // A player of Hortus, or a player as Lichess describes them (the « opponent » of a game under way…).
            new TwigFunction('person', fn (User|array|null $who): Person => $who instanceof User ? Person::of($who) : $this->people->ofLichess($who ?? [])),
        ];
    }
}
