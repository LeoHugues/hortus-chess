<?php

namespace App\Controller;

use App\Entity\PositionChallenge;
use App\Entity\User;
use App\Notification\FriendNotices;
use App\Notification\Notifier;
use App\Progress\Reward;
use App\Progress\Rewarder;
use App\Repository\FriendshipRepository;
use App\Repository\MistakeRepository;
use App\Repository\PositionChallengeRepository;
use App\Training\MistakeSheet;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** « Trouveras-tu mieux que moi ? »: a position of one's own mistakes, sent to a friend, and what they made of it. */
#[Route('/positions')]
final class PositionController extends AbstractController
{
    use JsonApi;

    public function __construct(
        private readonly PositionChallengeRepository $challenges,
        private readonly EntityManagerInterface $em,
        private readonly Notifier $notifier,
    ) {
    }

    #[Route('/envoyer', name: 'position_send', methods: ['POST'])]
    public function send(#[CurrentUser] User $user, Request $request, MistakeRepository $mistakes, FriendshipRepository $friendships): JsonResponse
    {
        $data = $this->readJson($request);
        $mistake = $mistakes->find((int) ($data['mistake'] ?? 0));
        if (null === $mistake || $mistake->getPlayer() !== $user) {
            return $this->jsonError('Cette position n’est plus dans tes erreurs.');
        }
        $friend = array_find($friendships->friendsOf($user), static fn (User $f): bool => $f->getId() === (int) ($data['friend'] ?? 0));
        if (null === $friend) {
            return $this->jsonError('Ce joueur n’est pas dans tes amis.');
        }
        if (null !== $this->challenges->findOneBy(['sender' => $user, 'receiver' => $friend, 'fen' => $mistake->getFen()])) {
            return $this->jsonError(\sprintf('%s a déjà reçu cette position.', $friend->getUsername()));
        }
        $challenge = new PositionChallenge($mistake, $friend);
        $this->em->persist($challenge);
        $this->em->flush();
        $this->notifier->notify($friend, FriendNotices::positionKey($challenge), FriendNotices::position($challenge));

        return new JsonResponse(['sent' => $friend->getUsername()]);
    }

    #[Route('/{id}', name: 'position_show', requirements: ['id' => '\d+'], methods: ['GET'])]
    public function show(#[CurrentUser] User $user, PositionChallenge $challenge, MistakeSheet $sheet): Response
    {
        if ($challenge->getReceiver() !== $user) {
            throw $this->createNotFoundException();
        }

        return $this->render('mistake/train.html.twig', [
            'mistakes' => [$sheet->ofFriend($challenge, $this->generateUrl('position_result', ['id' => $challenge->getId()]))],
            'context' => ['title' => 'Le défi de '.$challenge->getSender()->getUsername(), 'sub' => 'Trouve mieux que '.$challenge->getSender()->getUsername()],
            'done_url' => $this->generateUrl('puzzle_index'),
            'back_url' => $this->generateUrl('puzzle_index'),
        ]);
    }

    #[Route('/{id}/resultat', name: 'position_result', requirements: ['id' => '\d+'], methods: ['POST'])]
    public function result(#[CurrentUser] User $user, PositionChallenge $challenge, Request $request, Rewarder $rewarder): JsonResponse
    {
        if ($challenge->getReceiver() !== $user) {
            throw $this->createNotFoundException();
        }
        $found = (bool) ($this->readJson($request)['found'] ?? false);
        $first = $challenge->answer($found);
        $reward = $first && $found ? $rewarder->grant($user, 'mistake_fixed') : new Reward();
        $this->em->flush();
        if ($first) {
            $this->notifier->notify($challenge->getSender(), FriendNotices::positionAnswerKey($challenge), FriendNotices::positionAnswer($challenge));
        }

        return new JsonResponse(['reward' => $reward->toArray(), 'mastered' => false]);
    }
}
