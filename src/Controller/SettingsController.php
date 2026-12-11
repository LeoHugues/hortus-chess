<?php

namespace App\Controller;

use App\Entity\User;
use App\Settings\Settings;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\PasswordHasher\Hasher\UserPasswordHasherInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

/** The settings: the board, the sounds, the play aids. Each switch saves at once. */
final class SettingsController extends AbstractController
{
    #[Route('/reglages', name: 'settings_index', methods: ['GET', 'POST'])]
    public function index(#[CurrentUser] User $user, Request $request, EntityManagerInterface $em): Response
    {
        if ($request->isMethod('POST')) {
            if (!$this->isCsrfTokenValid('settings', $request->request->getString('_token'))) {
                throw $this->createAccessDeniedException();
            }
            $input = $request->request->all('settings');
            // Unchecked boxes are not sent: every switch the form shows is false unless present.
            foreach (Settings::DEFAULTS as $key => $default) {
                if (\is_bool($default)) {
                    $input[$key] = isset($input[$key]);
                }
            }
            $user->setSettings(Settings::applyChange(Settings::of($user), $input));
            $em->flush();

            return $this->redirectToRoute('settings_index', status: Response::HTTP_SEE_OTHER);
        }

        return $this->render('settings/index.html.twig', [
            'settings' => Settings::of($user),
            'boards' => Settings::BOARDS,
            'pieces' => Settings::PIECES,
            'tables' => Settings::TABLES,
        ]);
    }

    #[Route('/reglages/mot-de-passe', name: 'settings_password', methods: ['POST'])]
    public function password(#[CurrentUser] User $user, Request $request, UserPasswordHasherInterface $hasher, EntityManagerInterface $em): Response
    {
        if (!$this->isCsrfTokenValid('settings', $request->request->getString('_token'))) {
            throw $this->createAccessDeniedException();
        }
        $current = $request->request->getString('current');
        $new = $request->request->getString('new');
        if (!$hasher->isPasswordValid($user, $current)) {
            $this->addFlash('error', 'Le mot de passe actuel n’est pas le bon.');
        } elseif (mb_strlen($new) < 8) {
            $this->addFlash('error', 'Le nouveau mot de passe doit faire au moins 8 caractères.');
        } else {
            $user->setPassword($hasher->hashPassword($user, $new));
            $em->flush();
            $this->addFlash('success', 'Mot de passe changé.');
        }

        return $this->redirectToRoute('settings_index');
    }
}
