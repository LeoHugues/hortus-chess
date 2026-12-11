<?php

namespace App\Form;

use App\Entity\User;
use Symfony\Component\Form\AbstractType;
use Symfony\Component\Form\Extension\Core\Type\ChoiceType;
use Symfony\Component\Form\Extension\Core\Type\CountryType;
use Symfony\Component\Form\Extension\Core\Type\TextareaType;
use Symfony\Component\Form\Extension\Core\Type\TextType;
use Symfony\Component\Form\FormBuilderInterface;
use Symfony\Component\OptionsResolver\OptionsResolver;

final class ProfileType extends AbstractType
{
    public function buildForm(FormBuilderInterface $builder, array $options): void
    {
        $builder
            ->add('username', TextType::class, ['label' => 'Pseudo', 'attr' => ['autocapitalize' => 'off']])
            ->add('avatarColor', ChoiceType::class, ['label' => 'Couleur', 'choices' => array_combine(User::AVATAR_COLORS, User::AVATAR_COLORS), 'expanded' => true])
            ->add('avatarPiece', ChoiceType::class, [
                'label' => 'Pièce',
                'choices' => ['Cavalier' => 'N', 'Fou' => 'B', 'Tour' => 'R', 'Dame' => 'Q', 'Roi' => 'K', 'Pion' => 'P'],
                'expanded' => true,
            ])
            ->add('country', CountryType::class, ['label' => 'Pays', 'required' => false, 'placeholder' => '—', 'preferred_choices' => ['FR', 'BE', 'CH', 'CA', 'LU'], 'choice_translation_locale' => 'fr'])
            ->add('bio', TextareaType::class, ['label' => 'Quelques mots', 'required' => false, 'attr' => ['maxlength' => 160, 'rows' => 3]]);
    }

    public function configureOptions(OptionsResolver $resolver): void
    {
        $resolver->setDefaults(['data_class' => User::class]);
    }
}
