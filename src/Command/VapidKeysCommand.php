<?php

namespace App\Command;

use App\Notification\WebPushCrypto;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * A new VAPID key for the web app's notifications (src/Notification/WebPushSender.php), made once: it goes
 * in Coolify as VAPID_PRIVATE_KEY (docs/deploiement.md). Changing it later cuts the notifications of every
 * iPhone until its owner opens the app again.
 */
#[AsCommand(name: 'app:notifications:vapid', description: 'Makes the VAPID key of the web app’s notifications')]
final readonly class VapidKeysCommand
{
    public function __invoke(SymfonyStyle $io): int
    {
        $keys = WebPushCrypto::newKeys();
        $io->writeln('VAPID_PRIVATE_KEY='.$keys['private']);
        $io->note(\sprintf('À mettre dans Coolify (un secret). La clé publique, que les navigateurs reçoivent : %s', $keys['public']));

        return 0;
    }
}
