<?php

namespace App\Play;

use App\Chess\PgnReader;
use App\Entity\Game;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Enum\Speed;
use App\Progress\Rewarder;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

/** Keeps a game finished against one of the app's bots, and rewards it. */
final readonly class BotGameRecorder
{
    private const TERMINATIONS = ['mate', 'resign', 'outoftime', 'stalemate', 'repetition', 'insufficient', 'fiftymoves', 'draw', 'timevsinsufficient'];

    public function __construct(
        private EntityManagerInterface $em,
        private Rewarder $rewarder,
    ) {
    }

    /**
     * @param array<string, mixed> $payload bot, color, pgn, result ("1-0"…), termination, fen, timeControl
     *
     * @return array{game: Game, reward: array<string, mixed>}
     */
    public function record(User $player, array $payload): array
    {
        $bot = BotRoster::find((string) ($payload['bot'] ?? '')) ?? throw new \InvalidArgumentException('Unknown bot.');
        $color = 'black' === ($payload['color'] ?? 'white') ? 'black' : 'white';
        $pgn = (string) ($payload['pgn'] ?? '');
        $read = PgnReader::read($pgn);
        $result = GameResult::fromPgn((string) ($payload['result'] ?? '*'), $color);
        if (GameResult::Ongoing === $result) {
            throw new \InvalidArgumentException('The game is not over.');
        }
        $termination = \in_array($payload['termination'] ?? null, self::TERMINATIONS, true) ? $payload['termination'] : 'draw';
        $tc = TimeControl::fromString((string) ($payload['timeControl'] ?? ''));

        $game = new Game(
            player: $player,
            source: GameSource::Bot,
            externalId: Uuid::v7()->toRfc4122(),
            color: $color,
            opponent: $bot->name,
            result: $result,
            termination: $termination,
            speed: $tc?->speed() ?? Speed::Correspondence,
            timeControl: $tc ? ($tc->minutes * 60).'+'.$tc->increment : '-',
            rated: false,
            pgn: $pgn,
            finalFen: mb_substr((string) ($payload['fen'] ?? ''), 0, 100),
            plies: \count($read['moves']),
            playedAt: new \DateTimeImmutable(),
        );
        $game->setBot($bot->id);
        $game->setRatings(null, $bot->elo);
        $game->setOpening($read['tags']['ECO'] ?? null, $read['tags']['Opening'] ?? null);
        $this->em->persist($game->markRewarded());

        $reward = $this->rewarder->grant($player, match ($result) {
            GameResult::Win => 'game_win',
            GameResult::Draw => 'game_draw',
            default => 'game_loss',
        });
        $this->em->flush();

        return ['game' => $game, 'reward' => $reward->toArray()];
    }
}
