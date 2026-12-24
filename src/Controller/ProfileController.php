<?php

namespace App\Controller;

use App\Entity\User;
use App\Enum\GameSource;
use App\Enum\Speed;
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
use App\Stats\Period;
use App\Stats\PlayerStats;
use App\Stats\PlayerStatsReader;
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
    use Frames;

    /** The frame of the figures, asked for alone with another cadence or another span (profile/_stats.html.twig). */
    private const FIGURES = 'statistiques';

    public function __construct(
        private readonly GameRepository $games,
        private readonly EarnedBadgeRepository $badges,
        private readonly XpEntryRepository $xp,
        private readonly LessonProgressRepository $lessons,
        private readonly FriendshipRepository $friendships,
        private readonly Invitations $rules,
        private readonly People $people,
        private readonly PlayerStatsReader $stats,
    ) {
    }

    #[Route('/profil', name: 'profile_me', methods: ['GET'])]
    public function me(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): Response
    {
        $this->keepChoices($user, $request, $em);
        if ($this->asksFrame($request, self::FIGURES)) {
            return $this->render('profile/_stats.html.twig', ['stats' => $this->figures($user, $user), 'mine' => true]);
        }

        return $this->render('profile/show.html.twig', $this->profile($user, $user) + ['mine' => true, 'admin' => $this->rules->isAdmin($user)]);
    }

    #[Route('/joueur/{username}', name: 'profile_show', methods: ['GET'])]
    public function show(#[CurrentUser] User $user, string $username, Request $request, UserRepository $users, EntityManagerInterface $em): Response
    {
        $player = $users->findOneByUsername($username) ?? throw $this->createNotFoundException();
        if ($player === $user) {
            return $this->redirectToRoute('profile_me');
        }
        $this->keepChoices($user, $request, $em);
        if ($this->asksFrame($request, self::FIGURES)) {
            return $this->render('profile/_stats.html.twig', ['stats' => $this->figures($player, $user), 'mine' => false]);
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
            'outside' => $person->isOutside(),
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

    /** The span and the cadence just chosen, found again the next time, on any profile. */
    private function keepChoices(User $viewer, Request $request, EntityManagerInterface $em): void
    {
        $period = Period::tryFrom($request->query->getString('periode'));
        $speed = $request->query->getString('cadence');
        if (null !== $period) {
            Habits::keep($viewer, Habits::STATS_PERIOD, $period->value);
        }
        if (PlayerStatsReader::ALL === $speed || null !== Speed::tryFrom($speed)) {
            Habits::keep($viewer, Habits::STATS_SPEED, $speed);
        }
        $em->flush();
    }

    /** On the site the viewer follows, or else one where the player has games. */
    private function figures(User $player, User $viewer): PlayerStats
    {
        return $this->stats->read(
            $player,
            Habits::shown($viewer, $player, $this->games->sources($player)),
            Period::tryFrom(Habits::get($viewer, Habits::STATS_PERIOD) ?? '') ?? Period::Quarter,
            Habits::get($viewer, Habits::STATS_SPEED) ?? '',
        );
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

        $played = $this->games->sources($player);

        return [
            'player' => $player,
            'level' => Level::fromXp($player->getXp()),
            'platforms' => Habits::platforms($player),
            'platform' => Habits::shown($viewer, $player, $played),
            'bots' => \in_array(GameSource::Bot, $played, true),
            'stats' => $this->figures($player, $viewer),
            'head_to_head' => $player !== $viewer ? $this->games->recordAgainst($viewer, $player) : null,
            'puzzles_solved' => $this->xp->countFor($player, ['puzzle_clean', 'puzzle_helped']),
            'recent' => $recent,
            // The badges earned, the latest first, then the ones still to earn.
            'earned' => array_values(array_filter(array_map(Badge::tryFrom(...), array_keys($earned)))),
            'to_earn' => array_values(array_filter(Badge::cases(), static fn (Badge $b): bool => !isset($earned[$b->value]))),
            'heat' => $heat,
            'friends' => $this->friendships->friendsOf($player),
            'lessons_done' => $this->lessons->countCompleted($player, 'lesson:'),
            'openings_done' => $this->lessons->countCompleted($player, 'opening:'),
        ];
    }
}
