<?php

namespace App\Tests\Unit\Play;

use App\Entity\Game;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;
use App\Play\OnlineSetup;
use App\Play\TimeControl;
use App\Settings\Habits;
use PHPUnit\Framework\TestCase;

final class OnlineSetupTest extends TestCase
{
    public function testWithNothingPlayedItIsTenMinutes(): void
    {
        self::assertSame('10+0', OnlineSetup::of($this->player(), [])->clock);
    }

    public function testTheLastGamePlayedGivesTheCadence(): void
    {
        $player = $this->player();
        OnlineSetup::keep($player, OnlineSetup::LEVEL, '', new TimeControl(15, 10), true, 'random');

        self::assertSame('15+10', OnlineSetup::of($player, [], last: $this->game($player, '300+3', '-2 days'))->clock, 'asked for since');
        self::assertSame('5+3', OnlineSetup::of($player, [], last: $this->game($player, '300+3', '+1 minute'))->clock, 'played since');
    }

    public function testAgainstAStrangerABlitzPlayedOnLichessStaysChosen(): void
    {
        $player = $this->player();

        self::assertSame('3+2', OnlineSetup::of($player, [], last: $this->game($player, '180+2', '-1 hour'))->clock);
    }

    public function testACadenceNotOfferedAgainstTheOpponentIsLeft(): void
    {
        $player = $this->player();
        Habits::keep($player, Habits::OPPONENT, OnlineSetup::FRIENDS);
        $friends = [$this->player('margot'), $this->player('theo')];

        self::assertSame('10+0', OnlineSetup::of($player, $friends, last: $this->game($player, '60+0', '-1 hour'))->clock, 'no bullet between friends');
    }

    private function player(string $name = 'demo'): User
    {
        return (new User())->setUsername($name)->linkLichess($name.'_li', 'jeton', []);
    }

    private function game(User $player, string $clock, string $when): Game
    {
        return new Game($player, GameSource::Lichess, uniqid(), 'white', 'x', GameResult::Win, 'mate', Speed::Blitz, $clock, true, '1. e4 *', '', 1, new \DateTimeImmutable($when));
    }
}
