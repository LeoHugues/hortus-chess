<?php

namespace App\Entity;

use App\Repository\SentNotificationRepository;
use Doctrine\ORM\Mapping as ORM;

/**
 * A notification already sent to a player, by its key (« turn:<game>:<position> »): the watch that runs
 * every half minute (src/Notification/TurnWatcher.php) never says the same thing twice.
 */
#[ORM\Entity(repositoryClass: SentNotificationRepository::class)]
#[ORM\UniqueConstraint(name: 'sent_notification_key', columns: ['player_id', 'notice_key'])]
class SentNotification
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $player;

    #[ORM\Column(length: 100)]
    private string $noticeKey;

    #[ORM\Column]
    private \DateTimeImmutable $sentAt;

    public function __construct(User $player, string $noticeKey)
    {
        $this->player = $player;
        $this->noticeKey = $noticeKey;
        $this->sentAt = new \DateTimeImmutable();
    }

    public function getPlayer(): User
    {
        return $this->player;
    }

    public function getNoticeKey(): string
    {
        return $this->noticeKey;
    }
}
