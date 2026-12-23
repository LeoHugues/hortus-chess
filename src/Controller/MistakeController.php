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

    #[Route('', name: 'mistake_index', methods: ['GET'])]
    public function index(#[CurrentUser] User $user, MistakeRepository $mistakes, GameRepository $games, People $people): Response
    {
        $pending = $mistakes->findPending($user, 30);
        $unreviewed = $games->findUnreviewed($user, 5);
        $people->knowOpponents([...array_map(static fn (Mistake $m) => $m->getGame(), $pending), ...$unreviewed]);

        return $this->render('mistake/index.html.twig', [
            'due' => array_values(array_filter($pending, static fn (Mistake $m): bool => $m->isDue())),
            'resting' => array_values(array_filter($pending, static fn (Mistake $m): bool => !$m->isDue())),
            'due_count' => $mistakes->countDue($user),
            'pending' => $mistakes->countPending($user),
            'unreviewed' => $unreviewed,
        ]);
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
        // The page reads the idea of a mistake kept before the reviews did.
        if (null === $mistake->getMotif() && \is_string($data['motif'] ?? null) && PuzzleThemes::exists($data['motif'])) {
            $mistake->setMotif($data['motif']);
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
