<?php

namespace App\Tests\Functional;

use App\DataFixtures\AppFixtures;
use Doctrine\Common\DataFixtures\Executor\ORMExecutor;
use Doctrine\Common\DataFixtures\Loader;
use Doctrine\Common\DataFixtures\Purger\ORMPurger;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Tools\SchemaTool;
use Psr\Container\ContainerInterface;

/**
 * The schema and the demo data, built once for all the functional tests. Nothing rolls a test back
 * (no DAMA extension in phpunit.dist.xml): a test that writes uses names of its own.
 */
final class DemoDatabase
{
    private static bool $loaded = false;

    public static function ensure(ContainerInterface $container): void
    {
        if (self::$loaded) {
            return;
        }
        $em = $container->get(EntityManagerInterface::class);
        \DAMA\DoctrineTestBundle\Doctrine\DBAL\StaticDriver::setKeepStaticConnections(false);
        // Doctrine ORM 3.8 deprecates building the schema without the schema editor API.
        $em->getConfiguration()->setUseSchemaEditorApi(true);
        $tool = new SchemaTool($em);
        $tool->dropDatabase();
        $tool->createSchema($em->getMetadataFactory()->getAllMetadata());
        $loader = new Loader();
        $loader->addFixture($container->get(AppFixtures::class));
        (new ORMExecutor($em, new ORMPurger()))->execute($loader->getFixtures());
        \DAMA\DoctrineTestBundle\Doctrine\DBAL\StaticDriver::setKeepStaticConnections(true);
        self::$loaded = true;
    }
}
