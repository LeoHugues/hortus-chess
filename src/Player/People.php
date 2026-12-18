<?php

namespace App\Player;

use App\Entity\Game;
use App\Entity\User;
use App\Enum\GameSource;
use App\Repository\UserRepository;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Symfony\Contracts\Service\ResetInterface;

/**
 * Who is who: the names Lichess and Chess.com give, turned into the players of Hortus who linked those accounts.
 * One rule everywhere: a player of Hortus goes by their pseudo here, anyone else by their name there. Someone met
 * on Lichess leads to their page here (what Lichess tells of them), not away from the app.
 *
 * Each name is looked up once; a page that lists several asks for them together first (knowOpponents,
 * knowSides), in one query.
 */
final class People implements ResetInterface
{
    /** @var array<string, array<string, User|null>> by site, then by name in lower case; null: not of Hortus */
    private array $known = [];

    public function __construct(
        private readonly UserRepository $users,
        private readonly UrlGeneratorInterface $urls,
    ) {
    }

    public function reset(): void
    {
        $this->known = [];
    }

    /** @param iterable<Game> $games the games a page is about to list */
    public function knowOpponents(iterable $games): void
    {
        $names = [];
        foreach ($games as $game) {
            if (null === $game->getBot()) {
                $names[$game->getSource()->value][] = $game->getOpponent();
            }
        }
        foreach ($names as $source => $list) {
            $this->know($list, GameSource::from($source));
        }
    }

    /** @param iterable<array<string, mixed>|null> $sides players as Lichess describes them (see ofLichess) */
    public function knowSides(iterable $sides): void
    {
        $names = [];
        foreach ($sides as $side) {
            $names[] = self::lichessName($side ?? []);
        }
        $this->know($names, GameSource::Lichess);
    }

    /** The player of Hortus who linked this account, if any. */
    public function find(string $name, GameSource $source = GameSource::Lichess): ?User
    {
        $this->know([$name], $source);

        return $this->known[$source->value][mb_strtolower($name)] ?? null;
    }

    public function opponentOf(Game $game): Person
    {
        $name = $game->getOpponent();
        if (null !== $game->getBot() || GameSource::Bot === $game->getSource() || 'Anonyme' === $name) {
            return new Person($name);
        }

        return $this->person($name, $game->getSource());
    }

    /**
     * A player as Lichess describes them: the « opponent » of a game under way, the « challenger » or « destUser »
     * of a challenge (id, name or username; ai for its Stockfish).
     *
     * @param array<string, mixed> $side
     */
    public function ofLichess(array $side, string $nobody = 'Quiconque'): Person
    {
        if (isset($side['ai'])) {
            return new Person('Stockfish niveau '.$side['ai']);
        }
        $name = self::lichessName($side);

        return '' === $name ? new Person($nobody) : $this->person($name);
    }

    public function person(string $name, GameSource $source = GameSource::Lichess): Person
    {
        $user = $this->find($name, $source);
        if (null !== $user) {
            return Person::of($user);
        }

        return new Person($name, url: match ($source) {
            GameSource::Lichess => preg_match('/^[A-Za-z0-9_-]{2,30}$/', $name)
                ? $this->urls->generate('lichess_player', ['name' => $name])
                : 'https://lichess.org/@/'.rawurlencode($name),
            GameSource::ChessCom => 'https://www.chess.com/member/'.rawurlencode($name),
            GameSource::Bot => null,
        });
    }

    /** @param list<string> $names */
    private function know(array $names, GameSource $source): void
    {
        $known = $this->known[$source->value] ?? [];
        $new = [];
        foreach ($names as $name) {
            $key = mb_strtolower($name);
            if ('' !== $key && !\array_key_exists($key, $known)) {
                $new[$key] = null;
            }
        }
        if ([] === $new) {
            return;
        }
        // A name made of digits alone is an integer as an array key.
        $keys = array_map('strval', array_keys($new));
        $found = match ($source) {
            GameSource::Lichess => $this->users->byLichessNames($keys),
            GameSource::ChessCom => $this->users->byChesscomNames($keys),
            GameSource::Bot => [],
        };
        $this->known[$source->value] = $found + $new + $known;
    }

    /** @param array<string, mixed> $side */
    private static function lichessName(array $side): string
    {
        return (string) ($side['name'] ?? $side['username'] ?? $side['id'] ?? '');
    }
}
