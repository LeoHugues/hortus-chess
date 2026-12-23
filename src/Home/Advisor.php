<?php

namespace App\Home;

use App\Entity\Game;
use App\Entity\User;
use App\Learn\LessonCatalog;
use App\Lichess\LichessPuzzles;
use App\Player\People;
use App\Progress\StreakKeeper;
use App\Repository\DailyResultRepository;
use App\Repository\LessonProgressRepository;
use App\Repository\MistakeRepository;
use App\Repository\PositionChallengeRepository;
use App\Repository\TrainingSessionRepository;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;

/**
 * What would be the most useful to the player now, from what the app knows without asking Lichess: a friend who waits,
 * what is begun, what has just been played, then the day's training. The challenges and the games where it is their
 * turn come from Lichess: the page's own frame gives them to Michel when they land (home/_online.html.twig).
 */
final readonly class Advisor
{
    public function __construct(
        private PositionChallengeRepository $positions,
        private TrainingSessionRepository $sessions,
        private MistakeRepository $mistakes,
        private DailyResultRepository $dailies,
        private LessonProgressRepository $progress,
        private LessonCatalog $catalog,
        private LichessPuzzles $lichess,
        private StreakKeeper $streaks,
        private People $people,
        private UrlGeneratorInterface $urls,
    ) {
    }

    /** @param Game|null $toReview the last game, while it waits for its review */
    public function for(User $player, ?Game $toReview): Advice
    {
        if ($position = $this->positions->waitingFor($player, 1)[0] ?? null) {
            return new Advice(\sprintf('%s te met au défi : trouve le coup qui lui a échappé !', $position->getSender()->getUsername()), 'Relever le défi', $this->url('position_show', ['id' => $position->getId()]), 'cheer');
        }
        if ($session = $this->sessions->underWay($player)) {
            $left = \count(array_filter($session->getSteps(), static fn (array $s): bool => !isset($s['result'])));

            return new Advice(\sprintf('On n’a pas fini ta séance : encore %d position%s.', $left, $left > 1 ? 's' : ''), 'Reprendre', $this->url('training_step'), 'think');
        }
        if (null !== $toReview) {
            return new Advice(\sprintf('Ta partie contre %s est encore toute fraîche. On regarde ensemble où elle a basculé ?', $this->people->opponentOf($toReview)->name), 'Voir le bilan', $this->url('games_show', ['id' => $toReview->getId(), 'revoir' => 1]), 'think');
        }

        $done = $this->sessions->finishedToday($player);
        $streak = $this->streaks->current($player);
        $kept = $streak > 1 && !$this->streaks->isLitToday($player) ? \sprintf(' Et ta série de %d jours continue !', $streak) : '';
        $due = $this->mistakes->countDue($player);
        if (null === $done && $due > 0) {
            return new Advice(\sprintf('%s de tes parties %s à revoir. Dix minutes, et on n’en parle plus.%s', 1 === $due ? 'Une position' : $due.' positions', 1 === $due ? 'est prête' : 'sont prêtes', $kept), 'Ta séance', $this->url('puzzle_index'));
        }
        if (null === $done && $player->canSolvePuzzles()) {
            return new Advice('Ta séance du jour est prête : dix positions, choisies pour toi.'.$kept, 'Ta séance', $this->url('puzzle_index'));
        }
        $daily = $this->lichess->dailyIfKnown();
        if ($player->canSolvePuzzles() && null !== $daily && null === $this->dailies->of($player, $daily->id)) {
            return new Advice('Belle séance ! Il reste le problème du jour : tes amis ont le même.', 'Le problème du jour', $this->url('puzzle_daily'), 'cheer');
        }
        $lesson = $this->catalog->lessonToDo($this->progress->bySlug($player));
        if (null !== $lesson) {
            return new Advice(\sprintf('Et si je t’apprenais quelque chose ? « %s », en %d minutes.', $lesson['title'], $lesson['minutes']), 'Commencer', $this->url('learn_lesson', ['slug' => $lesson['slug']]));
        }

        return new Advice('Tu as bien travaillé. Maintenant, place au jeu !', 'Jouer', $this->url('play_index'), 'cheer');
    }

    /** @param array<string, mixed> $parameters */
    private function url(string $route, array $parameters = []): string
    {
        return $this->urls->generate($route, $parameters);
    }
}
