<?php

namespace App\Controller;

use App\Entity\User;
use App\Form\ProfileType;
use App\Invitation\Invitations;
use App\Player\People;
use App\Progress\Badge;
use App\Progress\Level;
use App\Repository\EarnedBadgeRepository;
use App\Repository\FriendshipRepository;
use App\Repository\GameRepository;
use App\Repository\LessonProgressRepository;
use App\Repository\UserRepository;
use App\Repository\XpEntryRepository;
use App\Settings\Habits;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\Form\FormError;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

final class ProfileController extends AbstractController
{
    public function __construct(
        private readonly GameRepository $games,
        private readonly EarnedBadgeRepository $badges,
        private readonly XpEntryRepository $xp,
        private readonly LessonProgressRepository $lessons,
        private readonly FriendshipRepository $friendships,
        private readonly Invitations $rules,
        private readonly People $people,
    ) {
    }

    #[Route('/profil', name: 'profile_me', methods: ['GET'])]
    public function me(#[CurrentUser] User $user): Response
    {
        return $this->render('profile/show.html.twig', $this->profile($user, $user) + ['mine' => true, 'admin' => $this->rules->isAdmin($user)]);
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

    /**
     * Who is behind a Lichess name, for the page of a game, which learns it from Lichess in the browser
     * (assets/chess/ui/whoIs.ts): the same name, face and link as templates/_ui/player.html.twig draws.
     */
    #[Route('/joueur-lichess/{name}', name: 'profile_by_lichess', requirements: ['name' => '[A-Za-z0-9_-]{2,30}'], methods: ['GET'])]
    public function byLichess(string $name): JsonResponse
    {
        $person = $this->people->person($name);

        return new JsonResponse([
            'name' => $person->name,
            'url' => $person->user ? $this->generateUrl('profile_show', ['username' => $person->name]) : $person->url,
            'outside' => null === $person->user,
            'avatar' => $person->user
                ? $this->renderView('_ui/avatar.html.twig', ['user' => $person->user, 'size' => 'sm'])
                : $this->renderView('_ui/initials.html.twig', ['name' => $person->name, 'size' => 'sm']),
        ]);
    }

    #[Route('/profil/modifier', name: 'profile_edit', methods: ['GET', 'POST'])]
    public function edit(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): Response
    {
        $admin = $this->rules->isAdmin($user);
        $form = $this->createForm(ProfileType::class, $user);
        $form->handleRequest($request);
        // The admins are known by their pseudo: no one else takes one, nor a variant of it.
        if ($form->isSubmitted() && !$admin && $this->rules->isAdmin($user)) {
            $form->get('username')->addError(new FormError('Ce pseudo est déjà pris.'));
        }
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

        $recent = $this->games->findRecent($player, 5);
        $this->people->knowOpponents($recent);
        $platform = Habits::platform($viewer, $player);

        return [
            'player' => $player,
            'level' => Level::fromXp($player->getXp()),
            'platforms' => Habits::platforms($player),
            'platform' => $platform,
            'ratings' => $this->games->latestRatings($player, $platform),
            'record' => $this->games->record($player),
            'head_to_head' => $player !== $viewer ? $this->games->recordAgainst($viewer, $player) : null,
            'puzzles_solved' => $this->xp->countFor($player, ['puzzle_clean', 'puzzle_helped']),
            'recent' => $recent,
            'badges' => Badge::cases(),
            'earned' => $earned,
            'heat' => $heat,
            'friends' => $this->friendships->friendsOf($player),
            'lessons_done' => $this->lessons->countCompleted($player, 'lesson:'),
            'openings_done' => $this->lessons->countCompleted($player, 'opening:'),
        ];
    }
}
