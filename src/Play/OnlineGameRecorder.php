<?php

namespace App\Play;

use App\Entity\Game;
use App\Entity\User;
use App\Enum\GameResult;
use App\Enum\GameSource;
use App\Import\LichessGameMapper;
use App\Lichess\LichessApi;
use App\Lichess\RatingHistory;
use App\Progress\Reward;
use App\Progress\Rewarder;
use App\Repository\GameRepository;
use Doctrine\ORM\EntityManagerInterface;

/** When a game played on Lichess from the app ends: it is fetched, kept and rewarded once. */
final readonly class OnlineGameRecorder
{
    public function __construct(
        private LichessApi $lichess,
        private LichessGameMapper $mapper,
        private GameRepository $games,
        private EntityManagerInterface $em,
        private Rewarder $rewarder,
        private RatingHistory $ratings,
    ) {
    }

    /** @return array{game: Game|null, reward: Reward} */
    public function record(User $player, string $gameId): array
    {
        $existing = $this->games->findOneBy(['player' => $player, 'source' => GameSource::Lichess, 'externalId' => $gameId]);
        if ($existing?->isRewarded()) {
            return ['game' => $existing, 'reward' => new Reward()];
        }
        // Already here without its XP: an import brought it before its page was opened.
        $game = $existing ?? $this->fetch($player, $gameId);
        if (null === $game) {
            return ['game' => null, 'reward' => new Reward()];
        }
        $this->em->persist($game->markRewarded());
        $reward = $this->rewarder->grant($player, match ($game->getResult()) {
            GameResult::Win => 'game_win',
            GameResult::Draw => 'game_draw',
            default => 'game_loss',
        });
        $this->em->flush();
        $this->ratings->forget((string) $player->getLichessUsername());

        return ['game' => $game, 'reward' => $reward];
    }

    private function fetch(User $player, string $gameId): ?Game
    {
        $json = $this->lichess->game($gameId);

        return $json && $player->getLichessUsername() ? $this->mapper->map($player, $json, $player->getLichessUsername()) : null;
    }
}
