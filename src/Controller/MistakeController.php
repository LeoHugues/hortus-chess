<?php

namespace App\Controller;

use App\Entity\Mistake;
use App\Entity\User;
use App\Progress\Reward;
use App\Progress\Rewarder;
use App\Repository\GameRepository;
use App\Repository\MistakeRepository;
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
    public function index(#[CurrentUser] User $user, MistakeRepository $mistakes, GameRepository $games): Response
    {
        return $this->render('mistake/index.html.twig', [
            'mistakes' => $mistakes->findPending($user, 30),
            'pending' => $mistakes->countPending($user),
            'unreviewed' => $games->findUnreviewed($user, 5),
        ]);
    }

    #[Route('/entrainement', name: 'mistake_train', methods: ['GET'])]
    public function train(#[CurrentUser] User $user, MistakeRepository $mistakes): Response
    {
        $list = $mistakes->findPending($user, 10);
        if (!$list) {
            return $this->redirectToRoute('mistake_index');
        }

        return $this->render('mistake/train.html.twig', [
            'mistakes' => array_map(fn (Mistake $m) => [
                'id' => $m->getId(),
                'fen' => $m->getFen(),
                'played' => $m->getPlayed(),
                'best' => $m->getBest(),
                'resultUrl' => $this->generateUrl('mistake_result', ['id' => $m->getId()]),
                'opponent' => $m->getGame()->getOpponent(),
                'moveLabel' => $m->getMoveLabel(),
            ], $list),
        ]);
    }

    #[Route('/{id}/resultat', name: 'mistake_result', requirements: ['id' => '\d+'], methods: ['POST'])]
    public function result(#[CurrentUser] User $user, Mistake $mistake, Request $request, Rewarder $rewarder, EntityManagerInterface $em): JsonResponse
    {
        if ($mistake->getPlayer() !== $user) {
            throw $this->createNotFoundException();
        }
        $found = (bool) ($this->readJson($request)['found'] ?? false);
        $mistake->record($found);
        $reward = $found ? $rewarder->grant($user, 'mistake_fixed') : new Reward();
        $em->flush();

        return new JsonResponse(['reward' => $reward->toArray(), 'mastered' => $mistake->isMastered()]);
    }
}
