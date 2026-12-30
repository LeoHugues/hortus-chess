<?php

namespace App\Settings;

use App\Entity\User;
use App\Enum\GameSource;

/**
 * The last choices of the player, found again the next time: the site whose figures they look at, the cadence
 * they play. Kept with their settings (User::getSettings), under a key of their own: nothing to show in the
 * settings page, nor to send to the boards.
 */
final class Habits
{
    private const KEY = 'habits';
    private const PLATFORM = 'platform';

    /** The cadences, one per way of playing: they do not offer the same ones. */
    public const CLOCK_BOT = 'clock-bot';
    public const CLOCK_ONLINE = 'clock-online';
    public const CLOCK_AI = 'clock-ai';
    /** When the cadence online was last asked for (a timestamp): a game played since says better what is played. */
    public const CLOCK_ONLINE_AT = 'clock-online-at';

    /** The last bot played (Lichess's Stockfish: BotRoster::LICHESS, with its level) and the pieces taken. */
    public const BOT = 'bot';
    /** Against what the last game was asked for, on the « Jouer » page: « bot », or « online » (Lichess). */
    public const PLAYS = 'plays';
    public const BOT_COLOR = 'bot-color';
    public const AI_LEVEL = 'ai-level';

    /** The figures of a profile (App\Stats): over which span, for which cadence. */
    public const STATS_PERIOD = 'stats-period';
    public const STATS_SPEED = 'stats-speed';

    /** How hard the puzzles are (App\Puzzle\Difficulty), for the training and the themes. */
    public const PUZZLE_DIFFICULTY = 'puzzle-difficulty';

    /** The level the player says is theirs, for the coach (App\Review\CoachLevel): none until they correct what he took them for. */
    public const COACH_LEVEL = 'coach-level';

    /**
     * The last coach who introduced themselves to the player (Settings::COACHES): Véra does it once on the home page,
     * for those who were here before her. Known from then on, as she is to those who chose at the welcome or in « Thème ».
     */
    public const COACH_MET = 'coach-met';

    /** The last game asked for on Lichess (App\Play\OnlineSetup): against whom, rated or not, with which pieces. */
    public const OPPONENT = 'opponent';
    public const RATED_LEVEL = 'rated-level';
    public const RATED_CHOSEN = 'rated-chosen';
    public const COLOR = 'color';

    public static function get(User $user, string $habit): ?string
    {
        $value = $user->getSettings()[self::KEY][$habit] ?? null;

        return \is_string($value) ? $value : null;
    }

    /** To be flushed by the caller. */
    public static function keep(User $user, string $habit, string $value): void
    {
        $settings = $user->getSettings();
        $settings[self::KEY] = [$habit => $value] + (\is_array($settings[self::KEY] ?? null) ? $settings[self::KEY] : []);
        $user->setSettings($settings);
    }

    /** Whether the coaches have still to be introduced: Véra came after the player, who has not chosen since. */
    public static function hasToMeetVera(User $player): bool
    {
        return 'vera' !== self::get($player, self::COACH_MET) && 'vera' !== Settings::coachOf($player)['id'];
    }

    /** To be flushed by the caller. */
    public static function metTheCoaches(User $player): void
    {
        self::keep($player, self::COACH_MET, 'vera');
    }

    /** @return list<GameSource> the sites the player linked, Lichess first */
    public static function platforms(User $player): array
    {
        return array_values(array_filter([
            $player->getLichessUsername() ? GameSource::Lichess : null,
            $player->getChesscomUsername() ? GameSource::ChessCom : null,
        ]));
    }

    /**
     * The site whose figures to show of [$player]: the one [$viewer] looked at last, when the player is on it;
     * Lichess otherwise. None when no site is linked.
     */
    public static function platform(User $viewer, User $player): ?GameSource
    {
        $linked = self::platforms($player);
        $last = GameSource::tryFrom(self::get($viewer, self::PLATFORM) ?? '');

        return \in_array($last, $linked, true) ? $last : ($linked[0] ?? null);
    }

    /**
     * Whose games to show of [$player]: the site [$viewer] chose (the bots are one), or else the first where there are
     * some. Lichess just linked, still empty, would otherwise hide the games already played against the bots.
     *
     * @param list<GameSource> $played where [$player] has games (App\Repository\GameRepository::sources)
     */
    public static function shown(User $viewer, User $player, array $played): GameSource
    {
        $chosen = GameSource::tryFrom(self::get($viewer, self::PLATFORM) ?? '');
        if (null !== $chosen && \in_array($chosen, [...self::platforms($player), ...$played], true)) {
            return $chosen;
        }
        foreach ([...self::platforms($player), GameSource::Bot] as $source) {
            if (\in_array($source, $played, true)) {
                return $source;
            }
        }

        return self::platform($viewer, $player) ?? GameSource::Bot;
    }

    public static function keepPlatform(User $viewer, GameSource $platform): void
    {
        self::keep($viewer, self::PLATFORM, $platform->value);
    }
}
