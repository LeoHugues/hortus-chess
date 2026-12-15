<?php

namespace App\Play;

use App\Entity\GameCall;
use App\Entity\User;
use App\Lichess\LichessApi;
use App\Lichess\LichessException;
use App\Notification\Notice;
use App\Notification\Notifier;
use App\Repository\FriendshipRepository;
use App\Repository\GameCallRepository;
use Doctrine\ORM\EntityManagerInterface;

/**
 * The calls between friends (App\Entity\GameCall): opened by a player, told to their friends, taken by the first
 * who wants it. The game is then a Lichess challenge from one to the other, accepted at once on behalf of the one
 * who called: both have asked for it. What was told is taken back as soon as the call is over.
 */
class GameCalls
{
    /** Called again within that time: the friends see it in the app, their phones do not ring again. */
    private const QUIET = '-10 minutes';

    public function __construct(
        private readonly GameCallRepository $calls,
        private readonly FriendshipRepository $friendships,
        private readonly Notifier $notifier,
        private readonly LichessApi $lichess,
        private readonly EntityManagerInterface $entityManager,
    ) {
    }

    /** @return list<GameCall> the calls of the player's friends that wait for someone */
    public function waitingFor(User $player): array
    {
        return $this->calls->openOf($this->friendships->friendsOf($player));
    }

    /** @return list<User> the friends who can answer: those who linked Lichess */
    public function friends(User $player): array
    {
        return array_values(array_filter($this->friendships->friendsOf($player), static fn (User $friend): bool => $friend->canPlayOnline()));
    }

    public function open(User $player, TimeControl $clock, bool $rated, string $color): GameCall
    {
        foreach ($this->calls->openOf([$player]) as $before) {
            $this->withdraw($before);
        }
        $rings = !$this->calls->calledSince($player, new \DateTimeImmutable(self::QUIET));
        $call = new GameCall($player, $clock, $rated, $color);
        $this->entityManager->persist($call);
        $this->entityManager->flush();
        foreach ($this->friends($player) as $friend) {
            $this->notifier->notify($friend, self::key($call), self::notice($call), $rings);
        }

        return $call;
    }

    public function withdraw(GameCall $call): void
    {
        if ($this->calls->close($call)) {
            $this->takeBack($call);
        }
    }

    /**
     * The friend plays it, if no one did before.
     *
     * @return string|null the game on Lichess; null when the call was over
     *
     * @throws LichessException when Lichess refused the game: the call waits again
     */
    public function take(GameCall $call, User $friend): ?string
    {
        if (!$this->calls->close($call, $friend)) {
            return null;
        }
        $player = $call->getPlayer();
        $clock = $call->getClock();
        $id = '';
        try {
            $challenge = $this->lichess->challenge($friend, (string) $player->getLichessUsername(), $clock->minutes, $clock->increment, $call->isRated(), $call->colorLeft());
            $id = (string) ($challenge['id'] ?? '');
            if ('' === $id) {
                throw new LichessException('Lichess n’a pas lancé la partie, réessaie dans un instant.');
            }
            $this->lichess->acceptChallenge($player, $id);
        } catch (LichessException $e) {
            if ('' !== $id) {
                try {
                    $this->lichess->cancelChallenge($friend, $id);
                } catch (LichessException) {
                    // It expires by itself, 20 seconds later.
                }
            }
            $this->calls->reopen($call);
            throw $e;
        }
        $call->begin($id);
        $this->entityManager->flush();
        $this->takeBack($call);
        // Their waiting page opens the game; the phone tells them when they looked elsewhere meanwhile.
        $this->notifier->notify($player, 'call-taken:'.$call->getId(), new Notice(
            title: 'Ta partie commence',
            body: \sprintf('%s répond à ton appel (%s) : à vous de jouer !', $friend->getUsername(), $clock->label()),
            path: Notifier::gamePath($id),
            channel: 'challenge',
            tag: 'challenge-'.$id,
        ));

        return $id;
    }

    /** The friend has the call on their screen: its notice is read. */
    public function seen(GameCall $call, User $friend): void
    {
        $this->notifier->takeBack(self::key($call), self::tag($call), $friend);
    }

    /** Run by the watch (src/Command/WatchTurnsCommand.php): the calls nobody took are over, and no longer news. */
    public function sweep(): void
    {
        foreach ($this->calls->expired() as $call) {
            $this->calls->markExpired($call);
            $this->takeBack($call);
        }
    }

    /** The page of a call: where its notice leads, and where the player waits. */
    public static function path(GameCall $call): string
    {
        return '/jouer/en-ligne/appel/'.$call->getId();
    }

    private function takeBack(GameCall $call): void
    {
        $this->notifier->takeBack(self::key($call), self::tag($call));
    }

    private static function key(GameCall $call): string
    {
        return 'call:'.$call->getId();
    }

    private static function tag(GameCall $call): string
    {
        return 'call-'.$call->getId();
    }

    private static function notice(GameCall $call): Notice
    {
        return new Notice(
            title: \sprintf('%s cherche une partie', $call->getPlayer()->getUsername()),
            body: \sprintf('%s %s, %s : le premier qui accepte joue.', $call->getSpeed()->label(), $call->getClock()->label(), $call->isRated() ? 'classée' : 'amicale'),
            path: self::path($call),
            channel: 'challenge',
            tag: self::tag($call),
        );
    }
}
