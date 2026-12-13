<?php

namespace App\Controller;

use App\Entity\User;
use App\Notification\Notice;
use App\Notification\PushSender;
use App\Repository\PushDeviceRepository;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/**
 * The phones to notify. The app gives its Firebase token through the page
 * (assets/controllers/push_controller.ts, android/…/NotificationsComponent.kt), and the profile sends a
 * test notification. On sign-out, the phone is forgotten (src/Notification/ForgetDeviceOnLogout.php).
 */
final class NotificationController extends AbstractController
{
    use JsonApi;

    public const SESSION_KEY = 'push_token';

    #[Route('/api/notifications/appareil', name: 'notifications_device', methods: ['POST'])]
    public function device(#[CurrentUser] User $user, Request $request, PushDeviceRepository $devices): JsonResponse
    {
        $token = $this->readJson($request)['token'] ?? null;
        if (!\is_string($token) || !preg_match('/^[A-Za-z0-9:_\-]{20,512}$/', $token)) {
            return $this->jsonError('Jeton invalide.');
        }
        $devices->register($user, $token);
        $request->getSession()->set(self::SESSION_KEY, $token);

        return new JsonResponse(['ok' => true]);
    }

    #[Route('/api/notifications/test', name: 'notifications_test', methods: ['POST'])]
    public function test(#[CurrentUser] User $user, Request $request, PushSender $push, PushDeviceRepository $devices): JsonResponse
    {
        $this->readJson($request);
        if (!$push->isEnabled()) {
            return $this->jsonError($push->problem() ?? 'Les notifications ne sont pas encore branchées sur le serveur.', 503);
        }
        if ([] === $devices->ofPlayer($user)) {
            return $this->jsonError('Aucun téléphone enregistré : ouvre l’appli et autorise les notifications.', 409);
        }
        $sent = $push->send($user, new Notice(
            title: 'Hortus Chess',
            body: 'Les notifications marchent : tu sauras quand c’est à toi de jouer.',
            // Not the profile, where the test is asked for: the app 1.0.105 does not show a notice about
            // the page on screen.
            path: '/',
            channel: 'test',
            tag: 'test',
        ));
        if (0 === $sent) {
            return $this->jsonError('Firebase n’a pas pris la notification : réessaie dans un instant.', 502);
        }

        return new JsonResponse(['sent' => $sent]);
    }
}
