<?php

namespace App\Form;

use App\Entity\User;
use App\Progress\PathPlan;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\EmailType;
use Symfony\Component\Form\Extension\Core\Type\PasswordType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;
use Symfony\Component\Validator\Constraints as Assert;

/** Signing up: a name, an e-mail, a password, a face (a piece on a colour) and one's level. */
final class RegistrationType extends AbstractType
{
    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $builder
            ->add('username', TextType::class, ['label' => 'Pseudo', 'attr' => ['autocomplete' => 'username', 'autocapitalize' => 'off']])
            ->add('email', EmailType::class, ['label' => 'E-mail', 'attr' => ['autocomplete' => 'email']])
            ->add('plainPassword', PasswordType::class, [
                'label' => 'Mot de passe',
                'mapped' => false,
                'attr' => ['autocomplete' => 'new-password'],
                'constraints' => [new Assert\NotBlank(message: 'Choisis un mot de passe.'), new Assert\Length(min: 8, minMessage: 'Au moins 8 caractères.', max: 4096)],
            ])
            ->add('avatarColor', ChoiceType::class, [
                'label' => 'Couleur',
                'choices' => array_combine(User::AVATAR_COLORS, User::AVATAR_COLORS),
                'expanded' => true,
            ])
            ->add('avatarPiece', ChoiceType::class, [
                'label' => 'Pièce',
                'choices' => ['Cavalier' => 'N', 'Fou' => 'B', 'Tour' => 'R', 'Dame' => 'Q', 'Roi' => 'K', 'Pion' => 'P'],
                'expanded' => true,
            ])
            ->add('start', ChoiceType::class, [
                'label' => 'Ton niveau',
                'mapped' => false,
                'choices' => array_combine(array_column(PathPlan::STARTS, 'label'), array_keys(PathPlan::STARTS)),
                'expanded' => true,
                'data' => 'debutant',
            ]);
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults(['data_class' => User::class]);
    }
}
