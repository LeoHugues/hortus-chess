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
use App\Settings\Settings;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;

/**
 * What would be the most useful to the player now, from what the app knows without asking Lichess: a friend who waits,
 * what is begun, what has just been played, then the day's training. The challenges and the games where it is their
 * turn come from Lichess: the page's own frame gives them to the coach when they land (home/_online.html.twig).
 * Each advice in both voices, Michel's then Véra's (Settings::speaker).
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
        $say = Settings::speaker($player);
        if ($position = $this->positions->waitingFor($player, 1)[0] ?? null) {
            return new Advice(\sprintf($say('%s te met au défi : trouve le coup qui lui a échappé !', '%s te met au défi. Vois-tu le coup qui lui a échappé ?'), $position->getSender()->getUsername()), 'Relever le défi', $this->url('position_show', ['id' => $position->getId()]), 'cheer');
        }
        if ($session = $this->sessions->underWay($player)) {
            $left = \count(array_filter($session->getSteps(), static fn (array $s): bool => !isset($s['result'])));

            return new Advice(\sprintf($say('On n’a pas fini ta séance : encore %d position%s.', 'Ta séance n’est pas finie : encore %d position%s. On reprend ?'), $left, $left > 1 ? 's' : ''), 'Reprendre', $this->url('training_step'), 'think');
        }
        if (null !== $toReview) {
            return new Advice(\sprintf($say('Ta partie contre %s est encore toute fraîche. On regarde ensemble où elle a basculé ?', 'Ta partie contre %s : où a-t-elle basculé ? Cherche, puis on vérifie ensemble.'), $this->people->opponentOf($toReview)->name), 'Voir le bilan', $this->url('games_show', ['id' => $toReview->getId(), 'revoir' => 1]), 'think');
        }

        $done = $this->sessions->finishedToday($player);
        $streak = $this->streaks->current($player);
        $kept = $streak > 1 && !$this->streaks->isLitToday($player) ? \sprintf($say(' Et ta série de %d jours continue !', ' Et ta série de %d jours, tu la continues ?'), $streak) : '';
        $due = $this->mistakes->countDue($player);
        if (null === $done && $due > 0) {
            return new Advice(\sprintf($say('%s de tes parties %s à revoir. Dix minutes, et on n’en parle plus.%s', '%s de tes parties %s à revoir. Que jouerais-tu, cette fois ?%s'), 1 === $due ? 'Une position' : $due.' positions', 1 === $due ? 'est prête' : 'sont prêtes', $kept), 'Ta séance', $this->url('puzzle_index'));
        }
        if (null === $done && $player->canSolvePuzzles()) {
            return new Advice($say('Ta séance du jour est prête : dix positions, choisies pour toi.', 'Dix positions, choisies pour toi. Combien du premier coup ?').$kept, 'Ta séance', $this->url('puzzle_index'));
        }
        $daily = $this->lichess->dailyIfKnown();
        if ($player->canSolvePuzzles() && null !== $daily && null === $this->dailies->of($player, $daily->id)) {
            return new Advice($say('Belle séance ! Il reste le problème du jour : tes amis ont le même.', 'Séance faite, beau travail. Et le problème du jour ? Tes amis ont le même.'), 'Le problème du jour', $this->url('puzzle_daily'), 'cheer');
        }
        $lesson = $this->catalog->lessonToDo($this->progress->bySlug($player));
        if (null !== $lesson) {
            return new Advice(\sprintf($say('Et si je t’apprenais quelque chose ? « %s », en %d minutes.', '« %s » : que sais-tu déjà ? %d minutes pour le vérifier.'), $lesson['title'], $lesson['minutes']), 'Commencer', $this->url('learn_lesson', ['slug' => $lesson['slug']]));
        }

        return new Advice($say('Tu as bien travaillé. Maintenant, place au jeu !', 'Tu as bien travaillé. Et sur l’échiquier, qu’en reste-t-il ? Va jouer.'), 'Jouer', $this->url('play_index'), 'cheer');
    }

    /** @param array<string, mixed> $parameters */
    private function url(string $route, array $parameters = []): string
    {
        return $this->urls->generate($route, $parameters);
    }
}
