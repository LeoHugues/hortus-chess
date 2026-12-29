<?php

namespace App\Controller;

use App\Entity\Mistake;
use App\Entity\User;
use App\Player\People;
use App\Progress\Reward;
use App\Progress\Rewarder;
use App\Puzzle\PuzzleThemes;
use App\Repository\FriendshipRepository;
use App\Repository\GameRepository;
use App\Repository\MistakeRepository;
use App\Training\Lessons;
use App\Training\MistakeSheet;
use App\Training\SessionKeeper;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** "Mes erreurs": the mistakes of one's own reviewed games, to find the right move this time. */
#[Route('/erreurs')]
final class MistakeController extends AbstractController
{
    use JsonApi;

    /** The positions of the list, at most. */
    private const LISTED = 30;

    #[Route('', name: 'mistake_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user, MistakeRepository $mistakes, GameRepository $games, People $people): Response
    {
        $pending = $mistakes->findPending($user, self::LISTED);
        $unreviewed = $games->findUnreviewed($user, 5);
        $people->knowOpponents([...array_map(static fn (Mistake $m) => $m->getGame(), $pending), ...$unreviewed]);

        return $this->render('mistake/index.html.twig', [
            'due' => Lessons::sort(array_values(array_filter($pending, static fn (Mistake $m): bool => $m->isDue()))),
            'resting' => array_values(array_filter($pending, static fn (Mistake $m): bool => !$m->isDue())),
            'due_count' => $mistakes->countDue($user),
            'pending' => $mistakes->countPending($user),
            'unnamed' => \count(array_filter($pending, MistakeSheet::awaitsLesson(...))),
            'unreviewed' => $unreviewed,
        ]);
    }

    /**
     * The mistakes of the list that were kept before what they teach was: the page reads them once, as their review would
     * (assets/controllers/mistake_lessons_controller.ts), and says it.
     */
    #[Route('/lecons', name: 'mistake_lessons', methods: ['GET'])]
    public function unnamed(#[CurrentUser] User $user, MistakeRepository $mistakes): JsonResponse
    {
        $unnamed = array_values(array_filter($mistakes->findPending($user, self::LISTED), MistakeSheet::awaitsLesson(...)));

        return new JsonResponse(['mistakes' => array_map(MistakeSheet::position(...), $unnamed)]);
    }

    #[Route('/lecons', name: 'mistake_name', methods: ['POST'])]
    public function name(#[CurrentUser] User $user, Request $request, MistakeRepository $mistakes, EntityManagerInterface $em): JsonResponse
    {
        $lessons = $this->readJson($request)['lessons'] ?? null;
        $named = 0;
        foreach (array_filter($mistakes->findPending($user, self::LISTED), MistakeSheet::awaitsLesson(...)) as $mistake) {
            $lesson = \is_array($lessons) ? $lessons[$mistake->getId()] ?? null : null;
            if (Lessons::exists($lesson)) {
                $mistake->setLesson($lesson);
                ++$named;
            }
        }
        $em->flush();

        return new JsonResponse(['named' => $named]);
    }

    /** The positions whose rest is over, one after the other; or the one touched in the list (?position=), alone. */
    #[Route('/entrainement', name: 'mistake_train', methods: ['GET'])]
    public function train(#[CurrentUser] User $user, Request $request, MistakeRepository $mistakes, People $people, MistakeSheet $sheet, FriendshipRepository $friendships): Response
    {
        $one = $mistakes->find($request->query->getInt('position'));
        $list = null !== $one && $one->getPlayer() === $user ? [$one] : $mistakes->findDue($user, 10);
        if (!$list) {
            return $this->redirectToRoute('mistake_index');
        }
        $people->knowOpponents(array_map(static fn (Mistake $m) => $m->getGame(), $list));

        return $this->render('mistake/train.html.twig', [
            'mistakes' => array_map(fn (Mistake $m) => $sheet->of($m, $this->generateUrl('mistake_result', ['id' => $m->getId()])) + ['gameUrl' => $this->generateUrl('games_show', ['id' => $m->getGame()->getId()])], $list),
            'context' => ['title' => 'Mes erreurs'],
            'done_url' => $this->generateUrl('mistake_index'),
            'back_url' => $this->generateUrl('mistake_index'),
            'friends' => $friendships->friendsOf($user),
        ]);
    }

    #[Route('/{id}/resultat', name: 'mistake_result', requirements: ['id' => '\d+'], methods: ['POST'])]
    public function result(#[CurrentUser] User $user, Mistake $mistake, Request $request, Rewarder $rewarder, SessionKeeper $sessions, EntityManagerInterface $em): JsonResponse
    {
        if ($mistake->getPlayer() !== $user) {
            throw $this->createNotFoundException();
        }
        $data = $this->readJson($request);
        $found = (bool) ($data['found'] ?? false);
        // The page reads the idea of a mistake kept before the reviews did, and what it teaches.
        if (null === $mistake->getMotif() && \is_string($data['motif'] ?? null) && PuzzleThemes::exists($data['motif'])) {
            $mistake->setMotif($data['motif']);
        }
        if (null === $mistake->getLesson() && Lessons::exists($data['lesson'] ?? null)) {
            $mistake->setLesson($data['lesson']);
        }
        // Found again before its rest was over, it is good practice, but proves nothing: no XP.
        // With a hint, it is not known yet: nothing moves, it comes back as it was.
        $helped = (bool) ($data['helped'] ?? false);
        $counted = !($found && $helped) && $mistake->record($found);
        $reward = $counted ? $rewarder->grant($user, 'mistake_fixed') : new Reward();
        if ($request->query->has('etape')) {
            $sessions->note($user, $request->query->getInt('etape'), SessionKeeper::result($found, $helped), $reward);
        }
        $em->flush();

        return new JsonResponse(['reward' => $reward->toArray(), 'mastered' => $counted && $mistake->isMastered(), 'rest' => $counted ? $mistake->daysOfRest() : null]);
    }
}
