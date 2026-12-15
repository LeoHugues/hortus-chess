<?php

namespace App\Controller;

use App\Entity\User;
use App\Play\BotGameRecorder;
use App\Play\BotRoster;
use App\Play\TimeControl;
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
    public function index(#[CurrentUser] User $user, GameRepository $games, FriendshipRepository $friendships, Request $request): Response
    {
        $friends = $friendships->friendsOf($user);
        $online = array_values(array_filter($friends, fn (User $f) => null !== $f->getLichessUsername()));
        $record = [];
        foreach (BotRoster::all() as $bot) {
            $record[$bot->id] = $games->record($user, $bot->name);
        }

        return $this->render('play/index.html.twig', [
            'bots' => BotRoster::all(),
            'record' => $record,
            'presets' => TimeControl::presets(),
            'online' => TimeControl::online(),
            'correspondence' => TimeControl::correspondence(),
            // The cadence played last, each way of playing having its own.
            'clocks' => [
                'bot' => Habits::get($user, Habits::CLOCK_BOT) ?? '',
                'online' => Habits::get($user, Habits::CLOCK_ONLINE) ?? '10+0',
                'ai' => Habits::get($user, Habits::CLOCK_AI) ?? '10+0',
            ],
            'friends' => $online,
            'friends_offline' => \count($friends) - \count($online),
            // The friend to challenge, from their profile (« Défier »).
            'challenge_to' => mb_strtolower($request->query->getString('defi')),
        ]);
    }

    /** The form of the "Jouer" page: a bot, a colour, a cadence. */
    #[Route('/bot', name: 'play_bot_start', methods: ['GET'])]
    public function start(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): Response
    {
        $bot = BotRoster::find($request->query->getString('bot')) ?? throw $this->createNotFoundException();
        $cadence = TimeControl::fromString($request->query->getString('cadence'))?->key();
        Habits::keep($user, Habits::CLOCK_BOT, $cadence ?? '');
        $em->flush();

        return $this->redirectToRoute('play_bot', array_filter([
            'id' => $bot->id,
            'couleur' => $request->query->getString('couleur', 'random'),
            'cadence' => $cadence,
        ]));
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
