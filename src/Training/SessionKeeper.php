<?php

namespace App\Training;

use App\Entity\TrainingSession;
use App\Entity\User;
use App\Progress\Reward;
use App\Progress\Rewarder;
use App\Puzzle\PuzzleThemes;
use App\Repository\MistakeRepository;
use App\Repository\TrainingSessionRepository;
use App\Repository\XpEntryRepository;

/** Notes how each step of a session goes, ends it (a bonus, the first of the day), and says what came of it. The caller flushes. */
final readonly class SessionKeeper
{
    public function __construct(
        private TrainingSessionRepository $sessions,
        private MistakeRepository $mistakes,
        private XpEntryRepository $xp,
        private Rewarder $rewarder,
    ) {
    }

    public static function result(bool $solved, bool $helped): string
    {
        return !$solved ? TrainingSession::MISSED : ($helped ? TrainingSession::HELPED : TrainingSession::CLEAN);
    }

    /** A step's result, added to its reward when it ends the session. $step comes from the page: another one is ignored. */
    public function note(User $player, int $step, string $result, Reward $reward): Reward
    {
        $session = $this->sessions->underWay($player);
        if (null === $session || $session->current() !== $step || !$session->note($step, $result, $reward->xp)) {
            return $reward;
        }

        return $this->close($session, $reward);
    }

    public function close(TrainingSession $session, Reward $reward = new Reward()): Reward
    {
        $first = 0 === $this->xp->countFor($session->getPlayer(), ['session_done'], new \DateTimeImmutable('today'));
        if ($session->finish() && $first && $session->count(TrainingSession::CLEAN) + $session->count(TrainingSession::HELPED) + $session->count(TrainingSession::MISSED) > 0) {
            $reward->merge($this->rewarder->grant($session->getPlayer(), 'session_done'));
        }

        return $reward;
    }

    /**
     * What came of it: the figures, the motif worked on, and what was missed (to look at again).
     *
     * @return array{clean: int, helped: int, missed: int, total: int, xp: int, motifs: list<array{name: string, clean: int, total: int}>, again: list<array{kind: string, id: int|string, title: string, detail: string, fen?: string, color?: string}>}
     */
    public function summary(TrainingSession $session): array
    {
        $motifs = [];
        $again = [];
        foreach ($session->getSteps() as $step) {
            $result = $step['result'] ?? TrainingSession::SKIPPED;
            if (TrainingSession::SKIPPED === $result) {
                continue;
            }
            $theme = $step['theme'] ?? null;
            if (null !== $theme) {
                $motifs[$theme] ??= ['name' => PuzzleThemes::name($theme), 'clean' => 0, 'total' => 0];
                ++$motifs[$theme]['total'];
                $motifs[$theme]['clean'] += TrainingSession::CLEAN === $result ? 1 : 0;
            }
            if (TrainingSession::MISSED !== $result) {
                continue;
            }
            if (TrainingSession::MISTAKE === $step['kind']) {
                $mistake = $this->mistakes->find($step['mistake'] ?? 0);
                if (null !== $mistake) {
                    $again[] = ['kind' => 'mistake', 'id' => (int) $mistake->getId(), 'title' => $mistake->getMoveLabel(), 'detail' => 'Elle reviendra dans une prochaine séance', 'fen' => $mistake->getFen(), 'color' => $mistake->getGame()->getColor()];
                }
            } elseif (isset($step['puzzle'])) {
                $again[] = ['kind' => 'puzzle', 'id' => $step['puzzle'], 'title' => null === $theme ? 'Problème' : PuzzleThemes::name($theme), 'detail' => 'Le revoir à tête reposée'];
            }
        }

        return [
            'clean' => $session->count(TrainingSession::CLEAN),
            'helped' => $session->count(TrainingSession::HELPED),
            'missed' => $session->count(TrainingSession::MISSED),
            'total' => $session->count(),
            'xp' => $session->xp(),
            'motifs' => array_values($motifs),
            'again' => $again,
        ];
    }
}
