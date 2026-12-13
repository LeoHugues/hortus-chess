<?php

namespace App\Form;

use App\Entity\User;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\EmailType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;

/**
 * A friend joining with an invitation: a pseudo, an e-mail and a face (a piece on a colour). No password:
 * they sign in with the passkey of their account at the identity provider (PocketId).
 */
final class GuestType extends AbstractType
{
    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $builder
            ->add('username', TextType::class, ['label' => 'Pseudo', 'attr' => ['autocomplete' => 'nickname', 'autocapitalize' => 'off', 'maxlength' => 24]])
            ->add('email', EmailType::class, ['label' => 'E-mail', 'attr' => ['autocomplete' => 'email']])
            ->add('avatarColor', ChoiceType::class, [
                'label' => 'Couleur',
                'choices' => array_combine(User::AVATAR_COLORS, User::AVATAR_COLORS),
                'expanded' => true,
            ])
            ->add('avatarPiece', ChoiceType::class, [
                'label' => 'Pièce',
                'choices' => ['Cavalier' => 'N', 'Fou' => 'B', 'Tour' => 'R', 'Dame' => 'Q', 'Roi' => 'K', 'Pion' => 'P'],
                'expanded' => true,
            ]);
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults(['data_class' => User::class]);
    }
}
