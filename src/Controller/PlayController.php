<?php

namespace App\Controller;

use App\Entity\User;
use App\Lichess\LichessApi;
use App\Lichess\LichessException;
use App\Play\BotGameRecorder;
use App\Play\BotRoster;
use App\Play\OnlineSetup;
use App\Play\TimeControl;
use App\Player\Presence;
use App\Player\Ratings;
use App\Repository\FriendshipRepository;
use App\Repository\GameRepository;
use App\Settings\Habits;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

#[Route('/jouer')]
final class PlayController extends AbstractController
{
    use JsonApi;

    #[Route('', name: 'play_index')]
    public function index(#[CurrentUser] User $user, GameRepository $games, FriendshipRepository $friendships, Request $request, Ratings $ratings, Presence $presence): Response
    {
        $friends = $friendships->friendsOf($user);
        $online = array_values(array_filter($friends, fn (User $f) => null !== $f->getLichessUsername()));
        // Those here now first, without waiting for Lichess: what it said last is enough.
        $statuses = $presence->of($online, ask: false);
        usort($online, static fn (User $a, User $b): int => $statuses[(int) $b->getId()]->online <=> $statuses[(int) $a->getId()]->online);
        $record = [];
        foreach (BotRoster::all() as $bot) {
            $record[$bot->id] = $games->record($user, $bot->name);
        }

        // « Un ami », from the disc's shortcuts (templates/_ui/nav.html.twig): the first of them, unless one is named.
        $challenge = $request->query->getString('defi') ?: ('ami' === $request->query->getString('contre') ? (string) ($online[0] ?? null)?->getLichessUsername() : '');
        $setup = OnlineSetup::of($user, $online, $challenge, $games->lastOnline($user));
        $chosen = array_filter($online, static fn (User $friend): bool => $friend->getLichessUsername() === $setup->friend);
        // The key chosen on arrival: a bot when asked for (the disc's shortcut), when it was the last, or without Lichess.
        $wanted = $request->query->getString('contre');
        $bot = 'bot' === $wanted || !$user->canPlayOnline() || ('' === $wanted && '' === $challenge && 'bot' === Habits::get($user, Habits::PLAYS));

        return $this->render('play/index.html.twig', [
            'setup' => $setup,
            'opponent' => $bot ? 'bot' : (\in_array($wanted, [OnlineSetup::LEVEL, OnlineSetup::FRIEND, OnlineSetup::NAME], true) ? $wanted : $setup->kind()),
            'setup_friend' => reset($chosen) ?: null,
            'families' => OnlineSetup::families(),
            'times' => [...TimeControl::online(), ...TimeControl::correspondence()],
            'bots' => BotRoster::all(),
            'record' => $record,
            'presets' => TimeControl::presets(),
            'last_bot' => [
                'id' => Habits::get($user, Habits::BOT) ?? '',
                'color' => Habits::get($user, Habits::BOT_COLOR) ?? 'random',
                'level' => (int) (Habits::get($user, Habits::AI_LEVEL) ?? 3),
            ],
            // The cadence played last, each way of playing having its own.
            'clocks' => [
                'bot' => Habits::get($user, Habits::CLOCK_BOT) ?? '',
                'ai' => Habits::get($user, Habits::CLOCK_AI) ?? '10+0',
            ],
            'friends' => $online,
            // What each is worth at each cadence (the player too: « Mon niveau »), and who is here, without waiting for it.
            'ratings' => $user->getLichessUsername() ? $ratings->of([$user, ...$online]) : [],
            'statuses' => $statuses,
            // Seen, but not to be challenged.
            'friends_offline' => array_values(array_filter($friends, static fn (User $f): bool => null === $f->getLichessUsername())),
        ]);
    }

    /**
     * Against a bot (the « bot » key of the « Jouer » page): an opponent, the pieces, a cadence, kept for the next time. Lichess's Stockfish is
     * one more opponent (levels 1 to 8): its game is played online, and starts at once.
     */
    #[Route('/bot', name: 'play_bot_start', methods: ['POST'])]
    public function start(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em, LichessApi $lichess): Response
    {
        $form = $request->request;
        if (!$this->isCsrfTokenValid('challenge', $form->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $online = BotRoster::LICHESS === $form->getString('bot');
        $bot = BotRoster::find($form->getString('bot'));
        if (null === $bot && !$online) {
            throw $this->createNotFoundException();
        }
        $color = \in_array($form->getString('couleur'), ['white', 'black'], true) ? $form->getString('couleur') : 'random';
        Habits::keep($user, Habits::PLAYS, 'bot');
        Habits::keep($user, Habits::BOT, $form->getString('bot'));
        Habits::keep($user, Habits::BOT_COLOR, $color);

        if (!$online) {
            $cadence = TimeControl::fromString($form->getString('cadence'))?->key();
            Habits::keep($user, Habits::CLOCK_BOT, $cadence ?? '');
            $em->flush();

            return $this->redirectToRoute('play_bot', array_filter(['id' => $bot->id, 'couleur' => $color, 'cadence' => $cadence]));
        }

        $level = max(1, min(8, $form->getInt('niveau', 3)));
        $tc = TimeControl::fromOnline($form->getString('cadence_lichess')) ?? new TimeControl(10, 0);
        Habits::keep($user, Habits::CLOCK_AI, $tc->key());
        Habits::keep($user, Habits::AI_LEVEL, (string) $level);
        $em->flush();
        try {
            $game = $lichess->challengeAi($user, $level, $tc->minutes, $tc->increment, $color, $tc->days);
        } catch (LichessException $e) {
            $this->addFlash('error', $e->getMessage());

            return $this->redirectToRoute('play_index', ['contre' => 'bot']);
        }

        return $this->redirectToRoute('online_game', ['id' => $game['id'] ?? '']);
    }

    #[Route('/bot/{id}', name: 'play_bot', requirements: ['id' => '[a-z]+'], methods: ['GET'])]
    public function bot(string $id, Request $request): Response
    {
        $bot = BotRoster::find($id) ?? throw $this->createNotFoundException();
        $color = $request->query->getString('couleur', 'white');
        if ('random' === $color || !\in_array($color, ['white', 'black'], true)) {
            $color = random_int(0, 1) ? 'white' : 'black';
        }
        $timeControl = TimeControl::fromString($request->query->getString('cadence'));

        return $this->render('play/bot.html.twig', [
            'bot' => $bot,
            'color' => $color,
            'time_control' => $timeControl,
            'resume' => $request->query->getBoolean('reprendre'),
        ]);
    }

    #[Route('/bot/enregistrer', name: 'play_bot_save', methods: ['POST'], priority: 10)]
    public function save(#[CurrentUser] User $user, Request $request, BotGameRecorder $recorder): JsonResponse
    {
        try {
            $saved = $recorder->record($user, $this->readJson($request));
        } catch (\InvalidArgumentException $e) {
            return $this->jsonError($e->getMessage());
        }

        return new JsonResponse([
            'reviewUrl' => $this->generateUrl('games_show', ['id' => $saved['game']->getId(), 'revoir' => 1]),
            'reward' => $saved['reward'],
        ]);
    }
}
