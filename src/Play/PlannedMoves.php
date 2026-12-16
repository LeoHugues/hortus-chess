<?php

namespace App\Play;

use App\Entity\PlannedMove;
use App\Entity\User;
use App\Lichess\LichessApi;
use App\Lichess\LichessException;
use App\Notification\Notice;
use App\Notification\PushSender;
use App\Player\People;
use App\Repository\PlannedMoveRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * The moves planned in correspondence games (src/Entity/PlannedMove.php), played for the player when their
 * turn comes, by the watch that runs every half minute (src/Notification/TurnWatcher.php): the app may be
 * closed for days, the plan still holds.
 *
 * At the player's turn, the move planned for that point of the game and that position is sent to Lichess,
 * which checks it (a move « whatever he plays » that has become illegal is refused, and forgotten). An
 * opponent who left the lines foreseen ends them all: the player is told it is their turn, as usual.
 */
class PlannedMoves
{
    public function __construct(
        private readonly LichessApi $lichess,
        private readonly PlannedMoveRepository $planned,
        private readonly PushSender $push,
        private readonly EntityManagerInterface $entityManager,
        private readonly People $people,
    ) {
    }

    /**
     * The player's plan, replaced by the moves sent by the game's page.
     *
     * @param list<array{ply: int, position: ?string, uci: string, label: string}> $moves
     */
    public function replace(User $player, string $gameId, array $moves): void
    {
        $this->planned->forget($player, $gameId);
        foreach ($moves as $move) {
            $this->entityManager->persist(new PlannedMove($player, $gameId, $move['ply'], $move['position'], $move['uci'], $move['label']));
        }
        $this->entityManager->flush();
    }

    /**
     * One look at the player's games under way (as /api/account/playing lists them): the planned moves due are
     * played, those the game went past are forgotten.
     *
     * @param list<array<string, mixed>> $playing
     *
     * @return list<string> the games where a move was played
     */
    public function play(User $player, array $playing): array
    {
        $games = $this->planned->gamesOf($player);
        if ([] === $games) {
            return [];
        }
        $played = [];
        $under = [];
        foreach ($playing as $game) {
            $id = (string) ($game['gameId'] ?? '');
            $under[] = $id;
            if (!\in_array($id, $games, true) || !($game['isMyTurn'] ?? false)) {
                continue;
            }
            $moves = $this->lichess->gameMoves($player, $id);
            if (null === $moves) {
                continue; // Lichess out of reach: next round.
            }
            $ply = \count($moves);
            // The list of games is a moment older than the moves: the player may have just played.
            if (('white' === ($game['color'] ?? 'white')) !== (0 === $ply % 2)) {
                continue;
            }
            $placement = explode(' ', (string) ($game['fen'] ?? ''))[0];
            $due = array_values(array_filter($this->planned->forGame($player, $id), static fn (PlannedMove $move): bool => $move->answers($ply, $placement)));
            // A move answering this very position goes before the one « whatever he plays ».
            usort($due, static fn (PlannedMove $a, PlannedMove $b): int => (null === $a->getPosition()) <=> (null === $b->getPosition()));
            $sent = false;
            if ([] !== $due) {
                try {
                    $this->lichess->move($player, $id, $due[0]->getUci());
                    $sent = true;
                    $played[] = $id;
                    $this->push->send($player, new Notice(
                        title: 'Coup prévu joué',
                        body: \sprintf('Contre %s : %s, comme tu l’avais prévu.', $this->people->ofLichess($game['opponent'] ?? [], 'ton adversaire')->name, $due[0]->getLabel()),
                        path: '/jouer/en-ligne/partie/'.$id,
                        channel: 'turn',
                        tag: 'game-'.$id,
                    ));
                } catch (LichessException) {
                    // Refused (no longer legal, the game moved meanwhile): forgotten, the player plays as usual.
                }
            }
            // The moves up to here have served. With no planned move played, the rest followed from one that was
            // not: the whole plan is forgotten, rather than a line coming back to life moves later.
            $this->planned->forget($player, $id, $sent ? $ply + 1 : null);
        }
        // The games that ended keep no plan (an empty list may only be Lichess out of reach: nothing forgotten then).
        foreach ([] === $under ? [] : array_diff($games, $under) as $ended) {
            $this->planned->forget($player, $ended);
        }

        return $played;
    }
}
