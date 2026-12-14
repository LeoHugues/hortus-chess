<?php

namespace App\Notification;

use App\Entity\User;
use App\Lichess\LichessApi;
use App\Repository\SentNotificationRepository;
use App\Repository\UserRepository;

/**
 * The challenges, told to the players: « X te défie » to the one challenged (at once when the challenge
 * comes from a player of Hortus, else at the watch's next round), and the answer to the one who challenged.
 * A challenge is a Lichess one (/api/challenge's shape): Lichess keeps it, Hortus only tells.
 */
class ChallengeNotifier
{
    public function __construct(
        private readonly Notifier $notifier,
        private readonly LichessApi $lichess,
        private readonly UserRepository $users,
        private readonly SentNotificationRepository $sent,
    ) {
    }

    /** @param array<string, mixed> $challenge a challenge the player received */
    public function received(User $player, array $challenge): bool
    {
        $id = (string) ($challenge['id'] ?? '');
        if ('' === $id || $this->sent->wasSent($player, 'challenge:'.$id)) {
            return false;
        }
        // From a player of Hortus: by the name the player knows them by here.
        $from = $challenge['challenger']['id'] ?? null;
        $friend = \is_string($from) ? $this->users->findOneByLichessUsername($from) : null;
        if (null !== $friend) {
            $challenge['challenger']['name'] = $friend->getUsername();
        }

        return $this->notifier->notify($player, 'challenge:'.$id, self::receivedNotice($challenge));
    }

    /**
     * A challenge the player just sent: when it goes to a player of Hortus, they are told at once. Read back
     * from Lichess, so that no one can be told of a challenge that does not exist.
     */
    public function sent(User $challenger, string $challengeId): bool
    {
        foreach ($this->lichess->challenges($challenger)['out'] as $challenge) {
            if (($challenge['id'] ?? null) !== $challengeId) {
                continue;
            }
            $challenge['challenger'] = ($challenge['challenger'] ?? []) + ['id' => mb_strtolower((string) $challenger->getLichessUsername())];
            $to = $challenge['destUser']['id'] ?? $challenge['destUser']['name'] ?? null;
            $player = \is_string($to) ? $this->users->findOneByLichessUsername($to) : null;

            return null !== $player && $player !== $challenger && $this->received($player, $challenge);
        }

        return false;
    }

    /**
     * The player answered a challenge: the one who sent it, when they are on Hortus, is told. A game in real
     * time is told by the waiting page itself: only a refusal goes to the inbox, without a push.
     *
     * @param array<string, mixed> $challenge
     */
    public function answered(User $player, array $challenge, bool $accepted): bool
    {
        $from = $challenge['challenger']['id'] ?? $challenge['challenger']['name'] ?? null;
        $challenger = \is_string($from) ? $this->users->findOneByLichessUsername($from) : null;
        $id = (string) ($challenge['id'] ?? '');
        if (null === $challenger || $challenger === $player || '' === $id) {
            return false;
        }
        $correspondence = self::isCorrespondence($challenge);
        if ($accepted && !$correspondence) {
            return false;
        }
        $name = $player->getUsername();
        $notice = $accepted
            ? new Notice('Défi accepté', \sprintf('%s a accepté ton défi (%s) : la partie commence.', $name, self::cadence($challenge)), '/jouer/en-ligne/partie/'.$id, 'challenge', 'challenge-'.$id)
            : new Notice('Défi refusé', \sprintf('%s a refusé ton défi (%s).', $name, self::cadence($challenge)), '/notifications', 'challenge', 'challenge-'.$id);

        return $this->notifier->notify($challenger, 'challenge-answer:'.$id, $notice, $correspondence);
    }

    /** @param array<string, mixed> $challenge */
    public static function receivedNotice(array $challenge): Notice
    {
        $from = (string) ($challenge['challenger']['name'] ?? $challenge['challenger']['id'] ?? 'Quelqu’un');

        return new Notice(
            title: 'Nouveau défi',
            body: \sprintf('%s te défie : %s, %s.', $from, self::cadence($challenge), ($challenge['rated'] ?? false) ? 'partie classée' : 'partie amicale'),
            path: '/notifications',
            channel: 'challenge',
            tag: 'challenge-'.($challenge['id'] ?? ''),
        );
    }

    /**
     * « 10+0 », « 3 j par coup ».
     *
     * @param array<string, mixed> $challenge
     */
    public static function cadence(array $challenge): string
    {
        $control = $challenge['timeControl'] ?? [];
        if (isset($control['show'])) {
            return (string) $control['show'];
        }
        if (isset($control['daysPerTurn'])) {
            return $control['daysPerTurn'].' j par coup';
        }
        if (isset($control['limit'])) {
            return intdiv((int) $control['limit'], 60).'+'.(int) ($control['increment'] ?? 0);
        }

        return 'en différé';
    }

    /** @param array<string, mixed> $challenge */
    public static function isCorrespondence(array $challenge): bool
    {
        return 'correspondence' === ($challenge['speed'] ?? null) || 'clock' !== ($challenge['timeControl']['type'] ?? 'clock');
    }
}
