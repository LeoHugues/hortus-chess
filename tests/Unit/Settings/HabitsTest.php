<?php

namespace App\Tests\Unit\Settings;

use App\Entity\User;
use App\Enum\GameSource;
use App\Settings\Habits;
use PHPUnit\Framework\TestCase;

final class HabitsTest extends TestCase
{
    public function testTheGamesShownAreWhereThereAreSome(): void
    {
        $player = new User();
        self::assertSame(GameSource::Bot, Habits::shown($player, $player, []));

        // Lichess just linked: still empty, it does not hide the games against the bots…
        $player->linkLichess('demo_lichess', 'jeton', []);
        self::assertSame(GameSource::Lichess, Habits::shown($player, $player, []));
        self::assertSame(GameSource::Bot, Habits::shown($player, $player, [GameSource::Bot]));
        self::assertSame(GameSource::Lichess, Habits::shown($player, $player, [GameSource::Lichess, GameSource::Bot]));

        // …unless the player asks for it.
        Habits::keepPlatform($player, GameSource::Lichess);
        self::assertSame(GameSource::Lichess, Habits::shown($player, $player, [GameSource::Bot]));
        Habits::keepPlatform($player, GameSource::Bot);
        self::assertSame(GameSource::Bot, Habits::shown($player, $player, [GameSource::Lichess, GameSource::Bot]));
        // The home page's ratings are a site's: the bots have none.
        self::assertSame(GameSource::Lichess, Habits::platform($player, $player));
    }
}
