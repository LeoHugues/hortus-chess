<?php

namespace App\Training;

use App\Entity\Mistake;
use App\Entity\TrainingSession;
use App\Entity\User;
use App\Lichess\LichessException;
use App\Lichess\LichessPuzzles;
use App\Repository\MistakeRepository;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;

/**
 * Chooses the steps of « Ta séance »: first what the player got wrong (in their games, then on Lichess), then the
 * motif they are the weakest at, and a harder one to end. What is announced on the page is what is played: the
 * choice is kept a few minutes, and dropped when something of it is done.
 */
final readonly class SessionComposer
{
    public const LENGTH = 10;
    /** A position takes about this long, in seconds. */
    private const PACE = 45;
    private const FROM_GAMES = 3;
    private const TO_REPLAY = 3;
    /** More of one motif in a row wears one out: a second one then shares the room. */
    private const OF_A_MOTIF = 5;
    private const KEPT = 600;

    public function __construct(
        private MistakeRepository $mistakes,
        private LichessPuzzles $lichess,
        private Motifs $motifs,
        private CacheInterface $cache,
    ) {
    }

    /**
     * @return list<array<string, mixed>> the steps (App\Entity\TrainingSession); none when there is nothing to train on
     *
     * @throws LichessException
     */
    public function compose(User $player): array
    {
        return $this->cache->get(self::key($player), function (ItemInterface $item) use ($player): array {
            $item->expiresAfter(self::KEPT);

            return $this->choose($player);
        });
    }

    /**
     * Without Lichess (not linked, or it does not answer): the player's own mistakes.
     *
     * @return list<array<string, mixed>>
     */
    public function fromGames(User $player, int $limit = self::LENGTH): array
    {
        return array_map(
            static fn (Mistake $m): array => ['kind' => TrainingSession::MISTAKE, 'mistake' => (int) $m->getId()],
            $this->mistakes->findDue($player, $limit),
        );
    }

    public function forget(User $player): void
    {
        $this->cache->delete(self::key($player));
    }

    /**
     * What a session is made of, in the player's words, in order: « 2 de tes parties », « 4 enfilades »…
     *
     * @param list<array<string, mixed>> $steps
     *
     * @return list<array{kind: string, count: int, label: string}>
     */
    public static function parts(array $steps): array
    {
        $parts = [];
        foreach ($steps as $step) {
            $key = $step['kind'].($step['theme'] ?? '');
            $parts[$key] ??= ['kind' => $step['kind'], 'count' => 0, 'theme' => $step['theme'] ?? null];
            ++$parts[$key]['count'];
        }

        return array_values(array_map(static fn (array $part): array => [
            'kind' => $part['kind'],
            'count' => $part['count'],
            'label' => match ($part['kind']) {
                TrainingSession::MISTAKE => \sprintf('%d de tes parties', $part['count']),
                TrainingSession::REPLAY => \sprintf('%d à refaire', $part['count']),
                TrainingSession::CHALLENGE => 1 === $part['count'] ? '1 défi' : \sprintf('%d défis', $part['count']),
                default => Motifs::counted((string) $part['theme'], $part['count']),
            },
        ], $parts));
    }

    /** @param list<array<string, mixed>> $steps */
    public static function minutes(array $steps): int
    {
        return max(1, (int) round(\count($steps) * self::PACE / 60));
    }

    /**
     * @return list<array<string, mixed>>
     *
     * @throws LichessException
     */
    private function choose(User $player): array
    {
        if (!$player->canSolvePuzzles()) {
            return $this->fromGames($player);
        }
        $replay = \array_slice($this->lichess->toReplay($player), 0, self::TO_REPLAY);
        $steps = [...$this->fromGames($player, self::FROM_GAMES), ...array_map(static fn (string $id): array => ['kind' => TrainingSession::REPLAY, 'puzzle' => $id], $replay)];

        // The room left, but the last one, for the weakest motif.
        $room = self::LENGTH - \count($steps) - 1;
        $weak = array_column(\array_slice($this->motifs->of($player), 0, 2), 'theme');
        $first = $room > self::OF_A_MOTIF ? (int) ceil($room / 2) : $room;
        foreach ([$first, $room - $first] as $i => $count) {
            for ($n = 0; $n < $count; ++$n) {
                $steps[] = ['kind' => TrainingSession::MOTIF, 'theme' => $weak[$i]];
            }
        }
        $steps[] = ['kind' => TrainingSession::CHALLENGE];

        return $steps;
    }

    private static function key(User $player): string
    {
        return 'training.session.'.$player->getId();
    }
}
