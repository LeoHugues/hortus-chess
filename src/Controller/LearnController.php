<?php

namespace App\Controller;

use App\Entity\User;
use App\Learn\LessonCatalog;
use App\Progress\Reward;
use App\Progress\Rewarder;
use App\Repository\GameRepository;
use App\Repository\LessonProgressRepository;
use App\Settings\Settings;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** "Apprendre": the lessons, step by step, and the openings to learn move by move. */
#[Route('/apprendre')]
final class LearnController extends AbstractController
{
    use JsonApi;

    public function __construct(
        private readonly LessonCatalog $catalog,
        private readonly LessonProgressRepository $progress,
    ) {
    }

    #[Route('', name: 'learn_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user, GameRepository $games): Response
    {
        $progress = $this->progress->bySlug($user);
        $lessons = $this->catalog->lessons();
        $done = \count(array_filter($lessons, fn (array $l) => ($progress['lesson:'.$l['slug']] ?? null)?->isCompleted()));

        return $this->render('learn/index.html.twig', [
            'lessons' => $lessons,
            'openings_white' => $this->catalog->openings('white'),
            'openings_black' => $this->catalog->openings('black'),
            'endgame_chapters' => $this->catalog->endgameChapters(),
            'progress' => $progress,
            'done' => $done,
            'lesson_now' => $this->catalog->lessonToDo($progress) ?? $this->catalog->lessonAgain(new \DateTimeImmutable('today')),
            // The first lesson not finished: where the round button of the tab bar takes up again.
            'resume' => array_values(array_filter($lessons, fn (array $l) => !($progress['lesson:'.$l['slug']] ?? null)?->isCompleted()))[0] ?? null,
            'played_white' => $games->favouriteOpenings($user, 'white', 3),
            'played_black' => $games->favouriteOpenings($user, 'black', 3),
        ]);
    }

    #[Route('/lecon/{slug}', name: 'learn_lesson', requirements: ['slug' => '[a-z0-9-]+'], methods: ['GET'])]
    public function lesson(#[CurrentUser] User $user, string $slug, Request $request): Response
    {
        $lesson = $this->catalog->lesson($slug) ?? throw $this->createNotFoundException();
        $progress = $this->progress->bySlug($user)['lesson:'.$slug] ?? null;
        $startAt = $progress && !$progress->isCompleted() && !$request->query->getBoolean('debut') ? $progress->getStep() : 0;

        return $this->render('learn/lesson.html.twig', [
            'lesson' => LessonCatalog::toldBy(Settings::coachOf($user)['id'], $lesson),
            'start_at' => min($startAt, \count($lesson['steps']) - 1),
            'completed' => $progress?->isCompleted() ?? false,
            'next' => $this->nextLesson($slug),
        ]);
    }

    #[Route('/lecon/{slug}/progression', name: 'learn_lesson_progress', requirements: ['slug' => '[a-z0-9-]+'], methods: ['POST'])]
    public function lessonProgress(#[CurrentUser] User $user, string $slug, Request $request, Rewarder $rewarder, EntityManagerInterface $em): JsonResponse
    {
        $lesson = $this->catalog->lesson($slug) ?? throw $this->createNotFoundException();
        $data = $this->readJson($request);
        $step = max(0, min(\count($lesson['steps']) - 1, (int) ($data['step'] ?? 0)));
        $progress = $this->progress->findOrCreate($user, 'lesson:'.$slug);
        $before = $progress->getStep();
        $progress->reach($step);
        $reward = new Reward();
        // XP for each step passed the first time, and for the lesson once.
        if ($step > $before && !$progress->isCompleted()) {
            $reward->merge($rewarder->grant($user, 'lesson_step'));
        }
        if (($data['done'] ?? false) && $step === \count($lesson['steps']) - 1 && $progress->complete()) {
            $reward->merge($rewarder->grant($user, 'lesson_done'));
        }
        $em->flush();

        return new JsonResponse(['reward' => $reward->toArray()]);
    }

    #[Route('/ouverture/{slug}', name: 'learn_opening', requirements: ['slug' => '[a-z0-9-]+'], methods: ['GET'])]
    public function opening(#[CurrentUser] User $user, string $slug): Response
    {
        $opening = $this->catalog->opening($slug) ?? throw $this->createNotFoundException();

        return $this->render('learn/opening.html.twig', [
            'opening' => LessonCatalog::toldBy(Settings::coachOf($user)['id'], $opening),
            'learnt' => ($this->progress->bySlug($user)['opening:'.$slug] ?? null)?->isCompleted() ?? false,
        ]);
    }

    #[Route('/ouverture/{slug}/apprise', name: 'learn_opening_done', requirements: ['slug' => '[a-z0-9-]+'], methods: ['POST'])]
    public function openingDone(#[CurrentUser] User $user, string $slug, Request $request, Rewarder $rewarder, EntityManagerInterface $em): JsonResponse
    {
        $this->catalog->opening($slug) ?? throw $this->createNotFoundException();
        $this->readJson($request);
        $progress = $this->progress->findOrCreate($user, 'opening:'.$slug);
        $reward = $progress->complete() ? $rewarder->grant($user, 'opening_learnt') : new Reward();
        $em->flush();

        return new JsonResponse(['reward' => $reward->toArray()]);
    }

    #[Route('/finale/{slug}', name: 'learn_endgame', requirements: ['slug' => '[a-z0-9-]+'], methods: ['GET'])]
    public function endgame(#[CurrentUser] User $user, string $slug): Response
    {
        $endgame = $this->catalog->endgame($slug) ?? throw $this->createNotFoundException();

        return $this->render('learn/endgame.html.twig', [
            'endgame' => LessonCatalog::toldBy(Settings::coachOf($user)['id'], $endgame),
            'next' => $this->catalog->nextEndgame($slug),
            'completed' => ($this->progress->bySlug($user)['endgame:'.$slug] ?? null)?->isCompleted() ?? false,
        ]);
    }

    /** An endgame won or held against the tablebase: XP the first time. */
    #[Route('/finale/{slug}/reussie', name: 'learn_endgame_done', requirements: ['slug' => '[a-z0-9-]+'], methods: ['POST'])]
    public function endgameDone(#[CurrentUser] User $user, string $slug, Request $request, Rewarder $rewarder, EntityManagerInterface $em): JsonResponse
    {
        $this->catalog->endgame($slug) ?? throw $this->createNotFoundException();
        $this->readJson($request);
        $progress = $this->progress->findOrCreate($user, 'endgame:'.$slug);
        $reward = $progress->complete() ? $rewarder->grant($user, 'endgame_done') : new Reward();
        $em->flush();

        return new JsonResponse(['reward' => $reward->toArray()]);
    }

    /** @return array<string, mixed>|null */
    private function nextLesson(string $slug): ?array
    {
        $lessons = $this->catalog->lessons();
        foreach ($lessons as $i => $lesson) {
            if ($lesson['slug'] === $slug) {
                return $lessons[$i + 1] ?? null;
            }
        }

        return null;
    }
}
