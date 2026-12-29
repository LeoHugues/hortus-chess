import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProbeLine } from '../../assets/chess/domain/coach/Evidence.ts';
import { keepers, type Moment, type Pick, STOPS } from '../../assets/chess/domain/coach/Journey.ts';
import { lessonOf } from '../../assets/chess/domain/coach/Lessons.ts';
import { LOAD, type Level } from '../../assets/chess/domain/coach/Pedagogy.ts';
import { FINDS, SLIPS } from '../../assets/chess/domain/coach/Rules.ts';
import { type Context, type PlyInput, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import type { MoveClass } from '../../assets/chess/domain/Review.ts';
import type { Color } from '../../assets/chess/domain/types.ts';
import { written } from './answers.ts';
import goodMoves from './fixtures/good-moves.json';
import moments from './fixtures/moments.json';
import { coachOf, LEVELS, journeyIn, plain, plies, stopOf } from './journeys.ts';

/** The way through a review (Journey.ts): which moves are worth a stop, what each of them teaches, at each level. */
const line = (moves: string, cp = 0): ProbeLine => ({ moves: moves.split(' ').filter(Boolean), cp, mate: null });
const ply = (fen: string, uci: string, cls: MoveClass, best: ProbeLine, reply: ProbeLine, second?: ProbeLine): PlyInput => ({ fen, uci, class: cls, phase: 'middlegame', evidence: { best, reply, ...(second ? { second } : {}) } });
const fixture = (id: string): Context => ((moments as unknown as Record<string, Context>)[id] ?? (goodMoves as unknown as Record<string, Context>)[id])!;

const nameOf = (index: number): string => `${Math.floor(index / 2) + 1}${index % 2 ? '…' : '.'}${plies[index]!.san}`;
const stops = (viewer: Color, level: Level, options = {}): string[] => coachOf(viewer, level, options).moments.map(({ index }) => nameOf(index));
/** A stop: its title before one has looked, the lesson, what to play instead, the rule. */
const card = ({ teaser, lesson, remedy, rule }: Moment): string[] => [teaser, lesson, ...(remedy ? [remedy] : []), rule];
/** A question: its title and its words, the hints, the answer. */
const asked = ({ quiz }: Moment): string[] => (quiz ? [`${quiz.title} ${plain(quiz.text)}`, ...quiz.hints.map(({ text }) => plain(text)), quiz.answers.join(' ')] : []);

describe('the reference game', () => {
    it('told to a beginner: three stops, three ideas on the board', () => {
        const { moments: way } = coachOf('white', 'debutant');
        expect(way.map(({ index }) => nameOf(index))).toEqual(['8.dxe5', '10.Nxe5', '12.Bxf6']);
        expect(way.map(card)).toEqual([
            ['Une menace oubliée', 'Ton fou reste attaqué', 'Sauve d’abord ton fou', 'Avant de jouer, demande-toi ce qu’il menace.'],
            ['Deux contre un', 'Deux contre un', 'Avant de prendre, compte les attaquants et les défenseurs.'],
            ['Le défenseur d’abord', 'Le défenseur d’abord', 'Une pièce qui n’a qu’un défenseur tombe avec lui.'],
        ]);
        expect(asked(way[0]!)).toEqual([
            'Que menace-t-il ? Il vient de jouer e5. Laquelle de tes pièces est en danger ? Touche-la.',
            'Regarde son pion e5 : un pion prend en diagonale.',
            'C’est un de tes fous.',
            'f4',
        ]);
        expect(plain(way[0]!.quiz!.tell('f4').text)).toBe('Son pion e5 l’attaque. Il est défendu, mais un fou vaut plus qu’un pion.');
        expect(way.map(({ praise }) => praise && plain(praise.text))).toEqual([
            null,
            'Son pion e5 était attaqué deux fois et défendu une seule fois. Tu l’as pris : bien vu !',
            'Son cavalier f6 protégeait son fou g4. Tu l’as pris : son fou n’a plus de défenseur.',
        ]);
    });

    it('told to a strong player: two moves compared, a move to find each time', () => {
        const { moments: way } = coachOf('white', 'confirme');
        expect(way.map(({ index }) => nameOf(index))).toEqual(['7.Nc3', '8.dxe5', '10.Nxe5', '12.Bxf6']);
        expect(way.map(card)).toEqual([
            ['Trouve mieux que Cc3', 'd5 gagne un temps', 'd5 d’abord', 'Avant de développer, cherche le coup qui gagne un temps.'],
            ['Trouve mieux que dxe5', 'dxe5 ne pare rien', 'Fg5 d’abord', 'Un échange ne répond pas à une menace.'],
            ['…Txd7 lâche e5', '…Txd7 lâche e5', 'Plusieurs façons de reprendre ? Compare ce que chacune abandonne.'],
            ['Le défenseur d’abord', 'Le défenseur d’abord', 'Après une prise, cherche la prise intermédiaire avant de reprendre.'],
        ]);
        // The combination is not over with its first move.
        expect(asked(way[3]!)).toEqual(['Et sur …Fxe2 ? Fxf6 est fort si tu as vu la suite. Il prend ton fou e2 : que joues-tu ?', 'Avant de reprendre, cherche une prise qui attaque.', 'C’est ton fou f6 qui joue.', 'f6g7']);
        expect(way[1]!.compared.map(({ san, best }) => [san, best])).toEqual([['Fg5', true], ['dxe5', false]]);
    });

    it('told to the one in between: the name of the motif, the answer to find', () => {
        const { moments: way } = coachOf('white', 'intermediaire');
        expect(way.map(({ index }) => nameOf(index))).toEqual(['7.Nc3', '8.dxe5', '10.Nxe5', '12.Bxf6']);
        expect(way.map(card).slice(0, 2)).toEqual([
            ['Un temps à gagner', 'd5 gagne un temps', 'Chasse son cavalier', 'Un coup qui attaque te fait gagner du temps.'],
            ['Une menace oubliée', 'Ton fou reste attaqué', 'Sauve d’abord ton fou', 'Il menace ? Pare, prends l’attaquant, ou menace plus fort.'],
        ]);
        expect(asked(way[1]!)).toEqual(['À toi de parer Il vient de jouer e5 et attaque ton fou f4. Trouve la parade.', 'Une de tes pièces doit se mettre à l’abri.', 'C’est ton fou f4 qui joue.', 'f4g5']);
    });

    it('two reviews of one game, a beginner’s and a strong player’s, have hardly a line in common', () => {
        const said = (level: Level) => new Set(coachOf('white', level).moments.flatMap((moment) => [...card(moment), ...asked(moment), moment.praise ? plain(moment.praise.text) : '']).filter((text) => text.length > 6));
        const [first, last] = [said('debutant'), said('confirme')];
        expect([...first].filter((text) => last.has(text))).toEqual(['Le défenseur d’abord', 'Son cavalier f6 protégeait son fou g4. Tu l’as pris : son fou n’a plus de défenseur.']);
    });

    it('ends on two rules: the one to work on, the one to keep', () => {
        const rules = (viewer: Color, level: Level) => keepers(coachOf(viewer, level).moments).map(({ rule }) => rule);
        expect(rules('white', 'debutant')).toEqual(['Avant de jouer, demande-toi ce qu’il menace.', 'Une pièce qui n’a qu’un défenseur tombe avec lui.']);
        expect(rules('white', 'confirme')).toEqual(['Un échange ne répond pas à une menace.', 'Après une prise, cherche la prise intermédiaire avant de reprendre.']);
        expect(rules('black', 'debutant')).toEqual(['Avant de jouer, demande-toi ce qu’il menace.', 'Un coup qui attaque te fait gagner du temps.']);
    });

    it('is told to the one who lost it as well, with a fine move among his mistakes', () => {
        expect(stops('black', 'debutant')).toEqual(['8…dxe5', '9…Rxd7', '11…Bb4']);
        expect(stops('black', 'confirme')).toEqual(['6…O-O-O', '8…dxe5', '9…Rxd7', '11…Bb4']);
        for (const level of LEVELS) expect(coachOf('black', level).moments.filter(({ kind }) => kind === 'fine')).toHaveLength(1);
    });
});

describe('the moves worth a stop', () => {
    it('are three for a beginner, five beyond, one fine move at least among them', () => {
        expect(STOPS).toEqual({ debutant: 3, intermediaire: 5, confirme: 5 });
        for (const viewer of ['white', 'black'] as const) {
            for (const level of LEVELS) {
                const way = coachOf(viewer, level).moments;
                expect(way.length).toBeLessThanOrEqual(STOPS[level]);
                expect(way.some(({ kind }) => kind === 'fine')).toBe(true);
                // The player's own moves, in the order of the game.
                expect(way.every(({ index }) => (index % 2 === 0) === (viewer === 'white'))).toBe(true);
                expect(way.map(({ index }) => index)).toEqual([...way.map(({ index }) => index)].sort((a, b) => a - b));
            }
        }
    });

    it('include the one the game turned on: the player’s own, or his answer to it', () => {
        // The game is told by 11…Fb4: White took advantage of it, Black played it.
        for (const level of LEVELS) {
            expect(coachOf('white', level).moments.filter(({ turning }) => turning).map(({ index }) => nameOf(index)), level).toEqual(['12.Bxf6']);
            expect(coachOf('black', level).moments.filter(({ turning }) => turning).map(({ index }) => nameOf(index)), level).toEqual(['11…Bb4']);
        }
    });

    it('come back from game to game: how many times, and first', () => {
        const times = (options = {}) => coachOf('black', 'debutant', options).moments.map(({ index, times: count }) => [nameOf(index), count]);
        // Two threats forgotten in this game already.
        expect(times()).toEqual([['8…dxe5', 0], ['9…Rxd7', 1], ['11…Bb4', 2]]);
        expect(times({ habits: { threat: 2 } })).toEqual([['8…dxe5', 0], ['9…Rxd7', 3], ['11…Bb4', 4]]);
        const score = (habits: Record<string, number>) => coachOf('white', 'debutant', { habits }).moments[0]!.score;
        expect(score({ threat: 2 })).toBeGreaterThan(score({ threat: 1 }));
        expect(score({ guard: 9 })).toBe(score({}));
    });

    it('tell a piece in danger once, not at each move it stays there', () => {
        const attacked = (fen: string, uci: string) => ply(fen, uci, 'blunder', line('f4d5', 0), line('e5f4', -350));
        const game = [
            attacked('6k1/5ppp/8/4p3/5N2/8/P4PPP/6K1 w - - 0 1', 'a2a3'),
            ply('6k1/5ppp/8/4p3/5N2/P7/5PPP/6K1 b - - 0 1', 'h7h6', 'miss', line('e5f4', -350), line('f4d5', 0)),
            attacked('6k1/5pp1/7p/4p3/5N2/P7/5PPP/6K1 w - - 0 2', 'a3a4'),
        ];
        expect(journeyIn(game, 'white', 'debutant').map(({ index, lesson }) => [index, lesson])).toEqual([[0, 'Ton cavalier reste attaqué']]);
        // Black had it to take: one more thing seen from the other side.
        expect(journeyIn(game, 'black', 'debutant').map(({ index, lesson }) => [index, lesson])).toEqual([[1, 'Un cavalier à prendre']]);
    });

    it('leave out a trade: nothing was there to win', () => {
        const trade = ply('rnbqkbnr/p1p1pppp/8/1p6/P1pP4/4P3/1P3PPP/RNBQKBNR b KQkq - 0 4', 'c7c6', 'mistake', line('b5a4 g1f3 g8f6 f1c4 e7e6', 97), line('a4b5 g8f6 f1c4 e7e6', 208));
        expect(journeyIn([trade], 'black', 'intermediaire').filter(({ kind }) => kind === 'chance')).toEqual([]);
    });

    it('leave out what Michel has no word for', () => {
        // « Coup difficile à voir, passons. »
        for (const id of ['capucine-leon/10.Ff4', 'margaux-gaspard/19.Cb4']) {
            expect(lessonOf(reason(fixture(id)).find(({ kind }) => kind === 'mistake')?.mistake ?? { cause: 'subtle' } as never)).toBeNull();
            for (const level of LEVELS) expect(stopOf(fixture(id), level)).toBeNull();
        }
    });

    it('for want of a fine move, castling will do, for a beginner', () => {
        const castles = ply('r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'e1g1', 'good', line('c2c3 g8f6 d2d4', 30), line('g8f6 d2d3', 20), line('e1g1 g8f6', 20));
        const way = (level: Level) => journeyIn([castles], 'white', level).map(({ key, lesson }) => [key, lesson]);
        expect(way('debutant')).toEqual([['castles', 'Le roi à l’abri']]);
        expect(way('intermediaire')).toEqual([]);
        expect(way('confirme')).toEqual([]);
    });
});

describe('the two rules of a game', () => {
    const pick = (kind: Pick['kind'], rule: string, score: number, turning = false): Pick => ({ index: 0, kind, key: 'threat', rule, teaches: rule, gift: 0, turning, times: 0, score });
    const kept = (...picks: Pick[]) => keepers(picks).map(({ rule }) => rule);

    it('the mistake that cost most, then the fine move of the game', () => {
        expect(kept(pick('fault', 'A', 10), pick('chance', 'B', 20), pick('fine', 'C', 5), pick('fine', 'D', 9))).toEqual(['B', 'D']);
        expect(kept(pick('fault', 'A', 10), pick('fine', 'C', 5, true), pick('fine', 'D', 9))).toEqual(['A', 'C']);
    });

    it('never the same one twice', () => {
        expect(kept(pick('fault', 'A', 10), pick('fine', 'A', 9), pick('fault', 'B', 3))).toEqual(['A', 'B']);
        expect(kept(pick('fault', 'A', 10), pick('fault', 'A', 9))).toEqual(['A']);
        expect(kept(pick('fine', 'C', 5))).toEqual(['C']);
        expect(kept()).toEqual([]);
    });
});

describe('what a stop teaches', () => {
    /** Teaser, lesson, what to play, rule: to a beginner, then to a strong player. */
    it.each([
        ['gaspard-capucine/10…Cd5', 'Une case dangereuse | Ton cavalier est à prendre | Attaque son fou | Avant de poser une pièce, regarde qui peut la prendre.', 'Trouve mieux que Cd5 | Cd5 perd un cavalier | a6 d’abord | Vérifie la case d’arrivée avant de calculer plus loin.'],
        ['ecole-pion-defendu/4.Cxe5', 'Un échange à compter | Un échange perdant | Laisse ce pion | Avant de prendre, compte qui peut reprendre.', 'Trouve mieux que Cxe5 | Cxe5 perd un cavalier | c3 d’abord | Calcule chaque prise jusqu’à la position calme.'],
        ['ecole-diagonale/5…cxb5', 'Un défenseur parti | La voie est ouverte | Laisse ton pion en c6 | Avant de bouger une pièce, regarde ce qu’elle protège.', 'Trouve mieux que cxb5 | cxb5 perd un cavalier | e6 d’abord | Avant de bouger un défenseur, trouve-lui un remplaçant.'],
        // A pinned piece that moves: the rule is about what it hides.
        ['ecole-clouage/1.Cg5', 'Une pièce clouée | Une pièce clouée | Attaque son fou | Avant de bouger une pièce, regarde ce qu’elle cache.', 'Trouve mieux que Cg5 | Cg5 perd la dame | h3 d’abord | Avant de bouger une pièce clouée, regarde ce qu’elle découvre.'],
        ['ecole-foie-frit/5…Cxd5', 'Un double danger | Deux cibles à la fois | Attaque son fou | Un seul coup peut attaquer deux de tes pièces : guette-le.', 'Trouve mieux que Cxd5 | La fourchette | Ca5 d’abord | Deux pièces sans défenseur finissent souvent en fourchette.'],
        ['ecole-petroff/4…Cf6', 'Un danger caché | Une attaque cachée | Mets ta dame à l’abri | Regarde aussi ce qui se cache derrière ses pièces.', 'Trouve mieux que Cf6 | Cf6 perd la dame | De7 d’abord | Une pièce alignée sur les tiennes attend que la voie s’ouvre.'],
        ['ecole-couloir/1…Tb2', 'Un danger pour ton roi | Il mate en un coup | Pare le mat d’abord | Avant de jouer, regarde tous les échecs qu’il peut donner.', 'Trouve mieux que Tb2 | Il mate en un coup | a2 d’abord | Quand ton roi manque de cases, calcule ses échecs d’abord.'],
        ['ecole-arche/9.Dd5', 'Une pièce sans issue | Ton fou est enfermé | Défends ton fou | Garde toujours une case de repli à tes pièces.', 'Trouve mieux que Dd5 | Ton fou est enfermé | Dc3 d’abord | Avant d’avancer une pièce, prévois son chemin de retour.'],
        ['ecole-pat/1.Dg6', 'Une victoire envolée | La victoire s’envole | Donne le mat | Quand il n’a presque plus rien, laisse une case à son roi.', 'Trouve mieux que Dg6 | La victoire s’envole | Dg7# d’abord | En gagnant, vérifie toujours qu’il lui reste un coup.'],
        // Something there was to take: the teaser never says what.
        ['ecole-dame-en-prise/3.d3', 'Une occasion manquée | Une dame à prendre | Prends sa dame | À chaque coup, cherche ce qui n’est pas défendu.', 'Trouve mieux que d3 | Cxg5 gagne la dame | Cxg5 d’abord | Une pièce sans défenseur est une cible : repère-les toutes.'],
        ['gaspard-gaspard/33.De3', 'Une occasion manquée | Deux cibles d’un coup | Attaque deux pièces | Cherche le coup qui attaque deux pièces à la fois.', 'Trouve mieux que De3 | Cd5, la fourchette | Cd5 d’abord | Deux cibles sans défenseur : cherche la case qui les relie.'],
        // Fine moves: they are named at once. A mate now, or a few moves later.
        ['blackburne/7…Cf3#', 'Échec et mat | Échec et mat | Regarde tous tes échecs avant de jouer.', 'Fe2 permet le mat | Fe2 permet le mat | Échecs, prises, attaques : toujours dans cet ordre.'],
        ['basile-margaux/31…Tc1+', 'Le mat arrive | Le mat arrive | Regarde tous tes échecs avant de jouer.', 'Le mat arrive | Le mat arrive | Échecs, prises, attaques : toujours dans cet ordre.'],
        ['margaux-leon/24.Rd2', 'Bien défendu | Bien défendu | Avant de jouer, demande-toi ce qu’il menace.', 'Bien défendu | Bien défendu | Une menace se pare avant tout le reste.'],
    ])('%s', (id, beginner, strong) => {
        expect(card(stopOf(fixture(id), 'debutant')!.moment).join(' | ')).toBe(beginner);
        expect(card(stopOf(fixture(id), 'confirme')!.moment).join(' | ')).toBe(strong);
    });

    it('the piece there was to take, rather than the pawn that goes instead', () => {
        const instead = (pawn: string): Context => ({ ply: ply(`6k1/5ppp/8/3n4/${pawn}/8/5PBP/6K1 w - - 0 1`, 'h2h3', 'mistake', line('g2d5 g8f8 g1g2', 500), line('d5f4 g2e4 g7g6', 20)) });
        expect(stopOf(instead('5P2'), 'debutant')!.moment).toMatchObject({ kind: 'chance', lesson: 'Un cavalier à prendre' });
        // A rook that goes counts for more than a knight.
        expect(stopOf(instead('5R2'), 'debutant')!.moment.kind).toBe('fault');
    });

    it('has a name in the list of « Mes erreurs », when a mistake can teach it', () => {
        const names = [...readFileSync('src/Training/Lessons.php', 'utf8').matchAll(/^ {8}'([\w:]+)' => \[/gm)].map(([, key]) => key!);
        // Those of a fine move; and what cannot be told.
        const finds = Object.keys(FINDS.michel).filter((key) => key !== 'parry' && key !== 'castles').map((key) => `chance:${key}`);
        expect(names.sort()).toEqual([...Object.keys(SLIPS.michel).filter((key) => key !== 'subtle'), ...finds].sort());
    });
});

describe('a level that counts', () => {
    it('one idea on a move for a beginner, two beyond', () => {
        expect(Object.values(LOAD)).toEqual([{ ideas: 1, moves: 3 }, { ideas: 2, moves: 4 }, { ideas: 2, moves: 5 }]);
        const ideas = (level: Level) => plies.map((_, i) => coachOf('white', level).commentAt(i)!.scenes.length);
        expect(Math.max(...ideas('debutant'))).toBe(1);
        expect(Math.max(...ideas('intermediaire'))).toBe(2);
    });

    it('its own words: a move won for a beginner, a tempo for the others', () => {
        // 7.d5 instead of 7.Cc3.
        const [first, last] = (['debutant', 'confirme'] as const).map((level) => written(coachOf('white', level).demonstrate(12, 'play')));
        expect(first).toEqual(['[↩ d5] d5 attaque son cavalier c6. Il doit s’en occuper tout de suite : un coup de gagné pour toi. À retenir : un coup qui attaque te fait gagner du temps. {d5—c6 (c6)}']);
        expect(last).toEqual(['[↩ d5] d5 attaque son cavalier c6 : un temps de gagné. {d5—c6 (c6)}']);
    });
});
