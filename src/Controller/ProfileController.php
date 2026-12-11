<?php

namespace App\Controller;

use App\Entity\User;
use App\Form\ProfileType;
use App\Progress\Badge;
use App\Progress\Level;
use App\Repository\EarnedBadgeRepository;
use App\Repository\FriendshipRepository;
use App\Repository\GameRepository;
use App\Repository\LessonProgressRepository;
use App\Repository\PuzzleAttemptRepository;
use App\Repository\UserRepository;
use App\Repository\XpEntryRepository;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

final class ProfileController extends AbstractController
{
    public function __construct(
        private readonly GameRepository $games,
        private readonly PuzzleAttemptRepository $attempts,
        private readonly EarnedBadgeRepository $badges,
        private readonly XpEntryRepository $xp,
        private readonly LessonProgressRepository $lessons,
        private readonly FriendshipRepository $friendships,
    ) {
    }

    #[Route('/profil', name: 'profile_me', methods: ['GET'])]
    public function me(#[CurrentUser] User $user): Response
    {
        return $this->render('profile/show.html.twig', $this->profile($user, $user) + ['mine' => true]);
    }

    #[Route('/joueur/{username}', name: 'profile_show', methods: ['GET'])]
    public function show(#[CurrentUser] User $user, string $username, UserRepository $users): Response
    {
        $player = $users->findOneByUsername($username) ?? throw $this->createNotFoundException();
        if ($player === $user) {
            return $this->redirectToRoute('profile_me');
        }

        return $this->render('profile/show.html.twig', $this->profile($player, $user) + [
            'mine' => false,
            'friendship' => $this->friendships->between($user, $player),
        ]);
    }

    #[Route('/profil/modifier', name: 'profile_edit', methods: ['GET', 'POST'])]
    public function edit(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): Response
    {
        $form = $this->createForm(ProfileType::class, $user);
        $form->handleRequest($request);
        if ($form->isSubmitted() && $form->isValid()) {
            $em->flush();
            $this->addFlash('success', 'Profil mis à jour.');

            return $this->redirectToRoute('profile_me');
        }
        if ($form->isSubmitted()) {
            $em->refresh($user);
        }

        return $this->render('profile/edit.html.twig', ['form' => $form], new Response(status: $form->isSubmitted() ? 422 : 200));
    }

    /** @return array<string, mixed> */
    private function profile(User $player, User $viewer): array
    {
        $earned = $this->badges->byCode($player);
        $perDay = $this->xp->perDay($player, 28);
        $max = max([1, ...array_values($perDay)]);
        $heat = [];
        for ($i = 27; $i >= 0; --$i) {
            $day = (new \DateTimeImmutable("-$i days"))->format('Y-m-d');
            $xp = $perDay[$day] ?? 0;
            $heat[] = ['day' => $day, 'xp' => $xp, 'level' => 0 === $xp ? 0 : (int) ceil(3 * $xp / $max)];
        }

        return [
            'player' => $player,
            'level' => Level::fromXp($player->getXp()),
            'ratings' => $this->games->latestRatings($player),
            'record' => $this->games->record($player),
            'head_to_head' => $player !== $viewer ? $this->games->record($viewer, $player->getUsername()) : null,
            'puzzles' => $this->attempts->totals($player),
            'history' => $this->attempts->ratingHistory($player, 60),
            'recent' => $this->games->findRecent($player, 5),
            'badges' => Badge::cases(),
            'earned' => $earned,
            'heat' => $heat,
            'friends' => $this->friendships->friendsOf($player),
            'lessons_done' => $this->lessons->countCompleted($player, 'lesson:'),
            'openings_done' => $this->lessons->countCompleted($player, 'opening:'),
        ];
    }
}
