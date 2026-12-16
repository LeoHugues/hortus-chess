<?php

namespace App\Play;

use App\Entity\Game;
use App\Entity\User;
use App\Enum\Speed;
use App\Settings\Habits;

/**
 * What the « En ligne » tab of the « Jouer » page proposes on arrival: against whom, at which cadence, rated or
 * not, with which pieces. It is the last game asked for (App\Settings\Habits): playing the same again is one tap.
 * The cadence is that of the last game played, when it came after (on Lichess's own site, say); 10 minutes else.
 */
final readonly class OnlineSetup
{
    /**
     * Against whom: a stranger of the player's level, a friend of Hortus, whichever friend comes first (chosen
     * among the friends, the name in place of theirs being ANYONE), anyone by their Lichess name.
     */
    public const LEVEL = 'niveau';
    public const FRIEND = 'ami';
    public const FRIENDS = 'amis';
    public const ANYONE = '*';
    public const NAME = 'pseudo';

    /** The cadences Lichess lets an application play, by kind of opponent: no bullet, and no blitz against a stranger. */
    public const FAMILIES = [
        self::LEVEL => [Speed::Rapid, Speed::Classical, Speed::Correspondence],
        self::FRIEND => [Speed::Blitz, Speed::Rapid, Speed::Classical, Speed::Correspondence],
        self::FRIENDS => [Speed::Blitz, Speed::Rapid, Speed::Classical],
        self::NAME => [Speed::Blitz, Speed::Rapid, Speed::Classical, Speed::Correspondence],
    ];

    /** Against a stranger, these are played on lichess.org: the page leads there. */
    public const ELSEWHERE = [Speed::Bullet, Speed::Blitz];

    private const USUAL_CLOCK = '10+0';

    private function __construct(
        public string $against,
        /** The friend chosen: their Lichess name; ANYONE; empty when there is none to choose. */
        public string $friend,
        /** The Lichess name written. */
        public string $name,
        public string $clock,
        /** Rated or not: a stranger and someone chosen each keep their own. */
        public bool $ratedLevel,
        public bool $ratedChosen,
        public string $color,
    ) {
    }

    /**
     * @param list<User> $friends   the friends who linked Lichess
     * @param string     $challenge the one to challenge, from their profile or the home page (a Lichess name)
     * @param Game|null  $last      the last game played against someone (GameRepository::lastOnline)
     */
    public static function of(User $player, array $friends, string $challenge = '', ?Game $last = null): self
    {
        [$against, $who] = explode(':', Habits::get($player, Habits::OPPONENT) ?? self::LEVEL, 2) + [1 => ''];
        if ('' !== $challenge) {
            [$against, $who] = [self::FRIEND, $challenge];
        }
        if (self::FRIENDS === $against && \count($friends) < 2) {
            // One friend alone is challenged, not called.
            $against = [] === $friends ? self::LEVEL : self::FRIEND;
            $who = (string) (reset($friends) ?: null)?->getLichessUsername();
        }
        $names = array_map(static fn (User $friend): string => (string) $friend->getLichessUsername(), $friends);
        $friend = self::FRIEND === $against ? self::among($names, $who) : null;
        if (self::FRIEND === $against && null === $friend) {
            // No longer a friend, or never was: their Lichess name still does.
            $against = '' !== $who ? self::NAME : self::LEVEL;
        }
        if (!isset(self::FAMILIES[$against])) {
            $against = self::LEVEL;
        }
        $asked = TimeControl::fromOnline(Habits::get($player, Habits::CLOCK_ONLINE) ?? '');
        $played = null !== $last ? TimeControl::fromRecorded($last->getTimeControl()) : null;
        $playedSince = null !== $played && $last->getPlayedAt()->getTimestamp() > (int) Habits::get($player, Habits::CLOCK_ONLINE_AT);
        $clocks = array_filter($playedSince ? [$played, $asked] : [$asked, $played]);
        $clock = array_find($clocks, static fn (TimeControl $tc): bool => self::offers($against, $tc));
        $color = Habits::get($player, Habits::COLOR);

        return new self(
            against: $against,
            friend: self::FRIENDS === $against ? self::ANYONE : ($friend ?? $names[0] ?? ''),
            name: self::NAME === $against ? $who : '',
            clock: $clock?->key() ?? self::USUAL_CLOCK,
            ratedLevel: '0' !== Habits::get($player, Habits::RATED_LEVEL),
            ratedChosen: '1' === Habits::get($player, Habits::RATED_CHOSEN),
            color: \in_array($color, ['white', 'black'], true) ? $color : 'random',
        );
    }

    /** Kept for the next time; to be flushed by the caller. */
    public static function keep(User $player, string $against, string $who, TimeControl $clock, bool $rated, string $color): void
    {
        Habits::keep($player, Habits::PLAYS, 'online');
        Habits::keep($player, Habits::OPPONENT, \in_array($against, [self::LEVEL, self::FRIENDS], true) ? $against : $against.':'.$who);
        Habits::keep($player, Habits::CLOCK_ONLINE, $clock->key());
        Habits::keep($player, Habits::CLOCK_ONLINE_AT, (string) time());
        Habits::keep($player, self::LEVEL === $against ? Habits::RATED_LEVEL : Habits::RATED_CHOSEN, $rated ? '1' : '0');
        Habits::keep($player, Habits::COLOR, $color);
    }

    public static function allows(string $against, TimeControl $clock): bool
    {
        return \in_array($clock->speed(), self::FAMILIES[$against] ?? [], true);
    }

    /** Offered on the page: played here, or, against a stranger, on lichess.org. */
    public static function offers(string $against, TimeControl $clock): bool
    {
        return self::allows($against, $clock) || (self::LEVEL === $against && \in_array($clock->speed(), self::ELSEWHERE, true));
    }

    /** @return array<string, list<string>> the families of cadences by kind of opponent, for the page */
    public static function families(): array
    {
        $families = [self::LEVEL => [...self::ELSEWHERE, ...self::FAMILIES[self::LEVEL]]] + self::FAMILIES;

        return array_map(static fn (array $speeds): array => array_map(static fn (Speed $speed): string => $speed->value, $speeds), $families);
    }

    public function rated(): bool
    {
        return self::LEVEL === $this->against ? $this->ratedLevel : $this->ratedChosen;
    }

    /** Which of the three choices of the page it belongs to: all one's friends are chosen among the friends. */
    public function kind(): string
    {
        return self::FRIENDS === $this->against ? self::FRIEND : $this->against;
    }

    /** What the button does, as the page names it (templates/play/_online.html.twig): « ami », « niveau-differe »… */
    public function situation(): string
    {
        return $this->against.(TimeControl::fromOnline($this->clock)?->isCorrespondence() ? '-differe' : '');
    }

    /** @param list<string> $names */
    private static function among(array $names, string $name): ?string
    {
        foreach ($names as $known) {
            if (0 === strcasecmp($known, $name)) {
                return $known;
            }
        }

        return null;
    }
}
