import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { see } from '../../assets/chess/domain/board/Exchange.ts';
import { Position } from '../../assets/chess/domain/board/Position.ts';
import { pawnStructure } from '../../assets/chess/domain/board/Structure.ts';
import { comment } from '../../assets/chess/domain/coach/Commentary.ts';
import { demonstrate } from '../../assets/chess/domain/coach/Demonstration.ts';
import { type CoachedPly, commentLineMove, GameCoach } from '../../assets/chess/domain/coach/GameCoach.ts';
import { levelOf, select } from '../../assets/chess/domain/coach/Pedagogy.ts';
import { reason, type Idea } from '../../assets/chess/domain/coach/Reasoning.ts';
import { storyOf, type StoryPly } from '../../assets/chess/domain/coach/Story.ts';
import { sentence } from '../../assets/chess/domain/coach/Words.ts';
import { phaseStarts } from '../../assets/chess/domain/GameReport.ts';
import type { MoveClass } from '../../assets/chess/domain/Review.ts';
import { written } from './answers.ts';
import goodMoves from './fixtures/good-moves.json';
import fixture from './fixtures/partie-a45-differee.json';

/**
 * The reference game (a correspondence game, 1.d4 Cf6 2.Ff4, won by White), reviewed by Stockfish with
 * scripts/record-review.ts: what Michel must understand of it.
 */
const plies = fixture.plies as unknown as Array<CoachedPly & { fen: string; uci: string }>;
const moves = plies.map((p) => ({ before: p.fen, lan: p.uci }));
const phases = phaseStarts([plies[0]!.fen, ...plies.map((p) => new Chess(p.fen).move(p.san).after)]);
const coaches = new Map<string, GameCoach>();
const coach = (viewer: 'white' | 'black' = 'white') => {
    if (!coaches.has(viewer)) coaches.set(viewer, GameCoach.of(plies, moves, phases, { viewer, level: 'intermediaire' })!);
    return coaches.get(viewer)!;
};
const plain = (html: string) => html.replace(/<[^>]+>/g, '');
const text = (index: number, viewer: 'white' | 'black' = 'white') => plain(coach(viewer).commentAt(index)!.phrases.join(' '));
const ideas = (index: number): Idea[] => coach().commentAt(index)!.ideas;
/** The index of a move: « 11… » is index 21. */
const at = (move: number, black = false) => (move - 1) * 2 + (black ? 1 : 0);

describe('Michel reads the reference game', () => {
    it('5.Fe2 lifts the pin', () => {
        expect(ideas(at(5)).map((i) => i.kind)).toContain('unpins');
        expect(text(at(5))).toContain('lève le clouage');
    });

    it('9.Dxd7+ trades the queens, it does not leave the queen en prise', () => {
        const kinds = ideas(at(9)).map((i) => i.kind);
        expect(kinds).toContain('trade');
        expect(kinds).not.toContain('mistake');
        expect(text(at(9))).toContain('Tu échanges les dames');
    });

    it('11.Fxe5 threatens to remove the defender of the bishop g4', () => {
        const threat = ideas(at(11)).find((i) => i.kind === 'threat');
        expect(threat?.theme).toBe('capturingDefender');
        expect(text(at(11))).toContain('Fxf6');
        expect(text(at(11))).toContain('S’il reprend (gxf6), Fxg4 gagne son fou');
    });

    it('11…Fb4 ignores that threat', () => {
        const ignored = ideas(at(11, true)).find((i) => i.kind === 'mistake')?.mistake;
        expect(ignored).toMatchObject({ cause: 'threat', fault: 'before', blow: { motif: 'guard', through: { square: 'f6' } } });
        expect(text(at(11, true))).toContain('Tu menaçais Fxf6 : son cavalier f6 protège son fou g4. S’il reprend (gxf6), Fxg4 prend son fou.');
    });

    it('12.Fxf6 removes the defender, and 12…gxf6 walks into it', () => {
        expect(ideas(at(12)).find((i) => i.kind === 'tactic')?.theme).toBe('capturingDefender');
        const fell = ideas(at(12, true)).find((i) => i.kind === 'tactic');
        expect(fell?.branch).toBe('fell');
        expect(text(at(12, true))).toContain('Après gxf6, Fxg4 gagne son fou');
    });

    it('13.Fxg4 takes the bishop and pins the rook, 14.Fxd7+ wins the quality', () => {
        expect(text(at(13))).toBe('Ton fou prend son fou g4, qui n’était pas défendu : tu gagnes une pièce. Ton fou g4 cloue sa tour d7 sur son roi : elle ne peut plus bouger.');
        expect(text(at(14))).toContain('la qualité');
    });

    it('19.Td3 offers an exchange when ahead', () => {
        const trade = ideas(at(19)).find((i) => i.kind === 'trade');
        expect(trade?.detail).toBe('offer');
        expect(text(at(19))).toContain('chaque échange te rapproche de la victoire');
    });

    it('the king walks in, in the endgame', () => {
        expect(ideas(at(24)).map((i) => i.kind)).toContain('kingActivity');
    });

    it('says no pins of pawns, and no vague threats', () => {
        expect(text(at(2))).not.toContain('cloue');
        for (let i = at(20); i < plies.length; i++) {
            for (const idea of ideas(i).filter((x) => x.kind === 'threat')) expect(idea.theme ?? idea.actors.length).toBeTruthy();
        }
    });

    it('speaks to Black the other way round', () => {
        expect(text(at(11, true), 'black')).toContain('Il menaçait Fxf6 : ton cavalier f6 protège ton fou g4. Si tu reprends (gxf6), Fxg4 prend ton fou.');
    });

    it('leaves what to play, and the rule to take away, to the one who asks', () => {
        for (const viewer of ['white', 'black'] as const) plies.forEach((_, i) => expect(text(i, viewer)).not.toMatch(/Mieux|plus précis|meilleure réponse|Bien vu|À retenir/));
        // 7.Cc3: that there was something, not what.
        expect(text(at(7))).toBe('Tu pouvais gagner un temps en attaquant son cavalier c6.');
    });

    it('gives the rule of a mistake once a game', () => {
        const taught = (viewer: 'white' | 'black') => plies.flatMap((_, i) => coach(viewer).commentAt(i)!.taught ?? []);
        for (const viewer of ['white', 'black'] as const) expect(new Set(taught(viewer)).size).toBe(taught(viewer).length);
        expect(coach('black').commentAt(at(9, true))!.taught).toBe('Il menace ? Pare, prends l’attaquant, ou menace plus fort.');
        // The opponent's mistakes teach nothing to the player's face.
        expect(plies.some((_, i) => i % 2 === 1 && coach().commentAt(i)!.taught)).toBe(false);
    });

    it('tells the word of the game', () => {
        const story = coach().story('white', 'win');
        expect(story?.kind).toBe('tactic');
        expect(story?.title).toBe('Élimination du défenseur');
        expect(story?.ply).toBe(at(12));
        // The title names the tactic, the sentence what it wins or costs.
        expect(plain(story!.text)).toContain('Le coup de la partie : 12.Fxf6 ! Tu gagnes');
        // The same loss as in the bubble of the mistake that allowed it (11…Fb4: « Fxg4 prend ton fou »).
        expect(plain(coach('black').story('black', 'loss')!.text)).toBe('Le tournant : 12.Fxf6. Tu perds ton fou. Regardons comment l’éviter.');
    });

    it('finds the player’s fine moves', () => {
        const feats = coach().feats('white').map((f) => f.code);
        expect(feats).toEqual(expect.arrayContaining(['capturingDefender', 'pin', 'exchange']));
        expect(coach('black').feats('black')).toEqual([]);
    });

    it('comments a line played out from the rest of the line', () => {
        // 12.Fxf6 gxf6 13.Fxg4 Td8 14.Fxd7+ Txd7, as the solution of a puzzle would be.
        const line = moves.slice(0, at(14, true) + 1);
        const commentary = commentLineMove(line, at(12), phases, { viewer: 'white', level: 'intermediaire' });
        expect(commentary.ideas.some((i) => i.theme === 'capturingDefender')).toBe(true);
    });

    it('is not made without the engine’s lines', () => {
        expect(GameCoach.of(plies.map(({ evidence: _, ...p }) => p), moves, phases, { viewer: 'white', level: 'debutant' })).toBeNull();
    });
});

describe('the word of the game', () => {
    // 1.e4 e5 2.Cf3 Cc6 3.Cxe5 ?? Cxe5
    const chess = new Chess();
    const short = ['e4', 'e5', 'Nf3', 'Nc6', 'Nxe5', 'Nxe5'].map((san, i): StoryPly => {
        const fen = chess.fen();
        const blunder = i === 4;
        return {
            fen, uci: chess.move(san).lan, san, phase: 'opening', class: blunder ? 'blunder' : 'best', loss: blunder ? 28 : 0, cp: i < 4 ? 30 : -320, mate: null,
            evidence: blunder ? { best: { moves: ['f1b5', 'a7a6'], cp: 30, mate: null }, reply: { moves: ['c6e5', 'd2d4', 'e5g6'], cp: -320, mate: null } } : {},
        };
    });

    it('says what the decisive blunder cost, to the one who made it and to the other', () => {
        expect(storyOf(short, 'white', 'loss')).toMatchObject({ title: 'La gaffe', ply: 4 });
        expect(plain(storyOf(short, 'white', 'loss')!.text)).toContain('Tout s’est joué sur 3.Cxe5 : tu y perds ton cavalier contre un pion.');
        expect(plain(storyOf(short, 'black', 'win')!.text)).toContain('Tout s’est joué sur 3.Cxe5 : il y perd son cavalier contre un pion, et tu en as profité.');
    });

    it('goes to what turned the game when the mate has no name', () => {
        // 1.e4 e5 2.Fc4 Cc6 3.Dh5 Cf6 ?? 4.Dxf7#
        const board = new Chess();
        const game = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'].map((san, i): StoryPly => {
            const fen = board.fen();
            const blunder = i === 5;
            return {
                fen, uci: board.move(san).lan, san, phase: 'opening', class: blunder ? 'blunder' : 'best', loss: blunder ? 50 : 0, cp: i < 5 ? 20 : null, mate: i < 5 ? null : 6 - i,
                evidence: blunder ? { best: { moves: ['g7g6', 'h5f3', 'g8f6'], cp: 20, mate: null }, reply: { moves: ['h5f7'], cp: null, mate: 1 } } : {},
            };
        });
        expect(storyOf(game, 'black', 'loss')).toMatchObject({ title: 'La gaffe', ply: 5 });
        expect(plain(storyOf(game, 'black', 'loss')!.text)).toContain('Tout s’est joué sur 3…Cf6 : ce coup permettait le mat.');
        expect(plain(storyOf(game, 'white', 'win')!.text)).toContain('Tout s’est joué sur 3…Cf6 : ce coup permettait le mat, et tu en as profité.');
        // The result of an imported game can be missing: the board tells who won.
        expect(storyOf(game, 'black', null)).toMatchObject({ title: 'La gaffe' });
    });

    it('tells the mistake that decided the game, not a tactic that came later', () => {
        // 3.Cxe5 ?? gives a knight; much later, Black wins a pair of pawns with a fork.
        const board = new Chess();
        const game = ['e4', 'e5', 'Nf3', 'Nc6', 'Nxe5', 'Nxe5', 'd4', 'Ng6', 'Bd3', 'Nf6', 'O-O', 'd5'].map((san, i): StoryPly => (
            { fen: board.fen(), uci: board.move(san).lan, san, phase: 'opening', class: i === 4 ? 'blunder' : 'good', loss: i === 4 ? 28 : 1, cp: i < 4 ? 30 : -320, mate: null, evidence: {} }
        ));
        const told: Record<number, Partial<Idea>> = {
            4: { kind: 'mistake', by: 'w', mistake: { cause: 'swap', blow: { by: 'b', motif: 'take', toll: { lost: ['n'], won: ['p'] } } } as unknown as Idea['mistake'] },
            11: { kind: 'tactic', by: 'b', theme: 'fork', gain: 2, toll: { lost: [], won: ['p', 'p'] } },
        };
        const read = (blunders: StoryPly[]) => storyOf(blunders, 'white', 'loss', 'white', (i) => (told[i] ? [told[i] as Idea] : []));
        expect(read(game)).toMatchObject({ title: 'La gaffe', ply: 4 });
        expect(plain(read(game)!.text)).toContain('Tout s’est joué sur 3.Cxe5 : tu y perds ton cavalier contre un pion.');
        // Given straight back by the opponent, it decided nothing: the fork is what is left to tell, and it is not « the turn ».
        const unpunished = game.map((ply, i) => (i === 5 ? { ...ply, class: 'blunder' as const, loss: 27 } : ply));
        expect(read(unpunished)).toMatchObject({ title: 'Fourchette', ply: 11 });
        expect(plain(read(unpunished)!.text)).toBe('Le moment clé : 6…d5. Tu perds deux pions. Regardons comment l’éviter.');
    });

    it('tells the piece that was there to take, when no tactic has a name', () => {
        const board = new Chess();
        const game = ['e4', 'e5', 'Nf3', 'Nc6', 'Nxe5', 'Nxe5'].map((san, i): StoryPly => (
            { fen: board.fen(), uci: board.move(san).lan, san, phase: 'opening', class: i === 4 ? 'blunder' : 'good', loss: i === 4 ? 28 : 1, cp: i < 4 ? 30 : -320, mate: null, evidence: {} }
        ));
        // Nothing says what 3.Cxe5 cost, but the knight that takes it does.
        const read = (detail?: string) => storyOf(game, 'white', 'loss', 'white', (i) => (i === 5 ? [{ kind: 'wins', by: 'b', salience: 50, actors: [], gain: 2, toll: { lost: ['p'], won: ['n'] }, ...(detail ? { detail } : {}) }] : []));
        expect(read()).toMatchObject({ title: 'Pièce en prise', ply: 5 });
        expect(plain(read()!.text)).toBe('Le moment clé : 3…Cxe5. Tu perds ton cavalier contre un pion. Regardons comment l’éviter.');
        // Something taken back is no gain to tell: the mistake alone.
        expect(read('back')).toMatchObject({ title: 'La gaffe', ply: 4 });
    });

    it('tells a mate by its name when it has one', () => {
        const board = new Chess('6k1/1r3ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
        const game = ['h3', 'Rb8', 'h4', 'Rb2', 'Rd8#'].map((san, i): StoryPly => ({ fen: board.fen(), uci: board.move(san).lan, san, phase: 'endgame', class: 'best', loss: 0, cp: i < 4 ? 0 : null, mate: i < 4 ? null : 0, evidence: {} }));
        expect(storyOf(game, 'black', 'loss')).toMatchObject({ title: 'Mat du couloir', ply: 4 });
        expect(plain(storyOf(game, 'black', 'loss')!.text)).toBe('Il conclut par un mat du couloir (3.Td8#). On retiendra le motif !');
    });
});

describe('what a tactic wins', () => {
    it('names the piece it takes, not another of the same worth', () => {
        // 1.e4 e5 2.Cf3 Cc6 3.Fc4 a6 4.Fxa6 ?? Txa6: the bishop, though a pair of knights goes off later in the line.
        const board = new Chess();
        for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'a6']) board.move(san);
        const before = { fen: board.fen(), uci: board.move('Bxa6').lan, class: 'blunder' as const, phase: 'opening' as const, evidence: {} };
        const ply = {
            fen: board.fen(), uci: board.move('Rxa6').lan, class: 'best' as const, phase: 'opening' as const,
            evidence: { reply: { moves: ['e1g1', 'd7d6', 'd2d4', 'g8f6', 'h2h3', 'c6d4', 'f3d4', 'e5d4', 'd1d4', 'f8e7'], cp: -250, mate: null } },
        };
        const { phrases } = comment({ ply, previous: before }, { viewer: 'black', level: 'debutant' });
        expect(plain(phrases.join(' '))).toBe('Ta tour prend son fou a6 : tu gagnes un fou contre un pion.');
    });
});

describe('the answer to a mistake of the opponent', () => {
    const said = (uci: string, reply: string[], next: string | null = null) => {
        const ply = { fen: '4k3/6p1/8/7n/8/2N5/4B3/4K3 w - - 0 1', uci, class: 'mistake' as const, phase: 'middlegame' as const, evidence: { best: { moves: ['e2h5'], cp: 500, mate: null }, reply: { moves: reply, cp: 100, mate: null } } };
        const context = { ply, previous: null, next };
        return written(demonstrate(context, reason(context), 'play', { viewer: 'black', level: 'debutant' }));
    };

    it('comes with what it does', () => {
        // 1.Ca4 forgets to take the knight h5, still attacked by the bishop.
        expect(said('c3a4', ['h5f4'])).toEqual(['[Cf4] Cf4 met ton cavalier à l’abri. {}']);
        expect(said('c3a4', ['g7g6'])).toEqual(['[g6] g6 défend ton cavalier h5. {g6—h5 (h5)}']);
    });

    it('is praised when it was found', () => {
        expect(said('c3a4', ['h5f4'], 'h5f4')).toEqual(['[Cf4] Cf4 met ton cavalier à l’abri. Bien vu, tu l’as joué ! {}']);
    });
});

describe('a piece there to take', () => {
    const position = (fen: string, uci: string, evidence = {}) => ({ fen, uci, class: 'best' as const, phase: 'opening' as const, evidence });

    it('is told as such, whatever name the tagger gives the line', () => {
        // 4.Dh5 g6: « Dégagement » for the tagger of Lichess, the queen attacked by a pawn for anyone.
        const before = position('r1bqkbnr/pppp1pp1/2n4p/4p3/2B1P3/2N5/PPPP1PPP/R1BQK1NR w KQkq - 0 4', 'd1h5');
        const chased = position('r1bqkbnr/pppp1pp1/2n4p/4p2Q/2B1P3/2N5/PPPP1PPP/R1B1K1NR b KQkq - 1 4', 'g7g6', {
            reply: { moves: ['h5f3', 'g8f6', 'c3d5', 'f8g7'], cp: -2, mate: null },
            threat: { moves: ['g6h5', 'g1f3', 'd7d6', 'c3b5', 'c8e6', 'c4e6', 'f7e6'], cp: -978, mate: null },
        });
        const threat = reason({ ply: chased, previous: before }).find((i) => i.kind === 'threat')!;
        expect(plain(sentence(threat, { viewer: 'white', level: 'debutant' }))).toBe('Il menace de prendre ta dame (gxh5).');
    });

    it('is said to have no defender when it has none', () => {
        // The knight d5 left alone, then held by a pawn and attacked by another.
        const threat = (fen: string, uci: string, next: string) => {
            const ply = position(fen, uci, { threat: { moves: [next], cp: 300, mate: null }, reply: { moves: ['e8e7'], cp: 0, mate: null } });
            return plain(sentence(reason({ ply, previous: null }).find((i) => i.kind === 'threat')!, { viewer: 'black', level: 'debutant' }));
        };
        expect(threat('4k3/8/8/3n4/8/8/8/R3K3 w Q - 0 1', 'a1d1', 'd1d5')).toBe('Il menace de prendre ton cavalier d5, qui n’est pas défendu (Txd5).');
        expect(threat('4k3/8/2p5/3n4/8/8/2P5/4K3 w - - 0 1', 'c2c4', 'c4d5')).toBe('Il menace de prendre ton cavalier d5 (cxd5).');
    });

    it('is a gain even when it has just taken something: a queen for a pawn', () => {
        const taking = position('4k3/8/1q6/8/8/8/1P6/2Q1K3 b - - 0 1', 'b6b2');
        const back = position('4k3/8/8/8/8/8/1q6/2Q1K3 w - - 0 2', 'c1b2');
        expect(plain(sentence(reason({ ply: back, previous: taking })[0]!, { viewer: 'white', level: 'debutant' }))).toBe('Ta dame prend sa dame : tu gagnes la dame contre un pion.');
        // A knight taken back for a knight is no gain.
        const knights = [position('4k3/8/2n5/8/3N4/4P3/8/4K3 b - - 0 1', 'c6d4'), position('4k3/8/8/8/3n4/4P3/8/4K3 w - - 0 2', 'e3d4')] as const;
        expect(reason({ ply: knights[1], previous: knights[0] }).map((i) => i.kind)).toContain('recapture');
    });
});

describe('a piece in front of another of its kind', () => {
    it('offers an exchange, and threatens nothing', () => {
        // 1.Fg3 looks at the bishop d6, that nothing defends; Black would rather take: Fxg3 hxg3.
        const evidence = { threat: { moves: ['g3d6', 'e8f7'], cp: 350, mate: null }, reply: { moves: ['d6g3', 'h2g3'], cp: 0, mate: null } };
        const ply = { fen: '4k3/8/3b4/8/7B/8/7P/4K3 w - - 0 1', uci: 'h4g3', class: 'best' as const, phase: 'endgame' as const, evidence };
        const seen = (at: typeof ply) => reason({ ply: at, previous: null }).map(({ kind, detail }) => (detail ? `${kind} ${detail}` : kind)).filter((kind) => /^(trade|threat)/.test(kind));
        expect(seen(ply)).toEqual(['trade offer']);
        // Black would leave: the bishop is what it is about.
        expect(seen({ ...ply, evidence: { ...evidence, reply: { moves: ['d6e7', 'e1e2'], cp: 0, mate: null } } })).toEqual(['threat']);
    });
});

describe('a capture after a loss', () => {
    /** What White says of a capture on h5, Black having just taken something on a4. */
    const taking = (prey: string, victim: string) => {
        const fen = `r5k1/8/8/7${victim}/${prey}7/8/4B3/4K3 b - - 0 1`;
        const previous = { fen, uci: 'a8a4', class: 'best' as const, phase: 'middlegame' as const, evidence: {} };
        const ply = { ...previous, fen: new Chess(fen).move('Rxa4').after, uci: 'e2h5' };
        return plain(sentence(reason({ ply, previous })[0]!, { viewer: 'white', level: 'debutant' }));
    };

    it('is told as an exchange, not as a gain', () => {
        expect(taking('N', 'n')).toBe('Ton fou prend son cavalier h5 en échange.');
        expect(taking('N', 'b')).toBe('Ton fou prend son fou h5 en échange.');
    });

    it('gets something back when it takes less, wins the difference when it takes more', () => {
        expect(taking('R', 'n')).toBe('Ton fou prend son cavalier h5 : tu récupères une pièce.');
        expect(taking('P', 'n')).toBe('Ton fou prend son cavalier h5, qui n’était pas défendu : tu gagnes un cavalier contre un pion.');
    });
});

describe('a pin', () => {
    const pinned = (piece: string) => {
        const ply = { fen: `6k1/8/8/8/8/2q5/8/5${piece}K1 b - - 0 1`, uci: 'c3c1', class: 'best' as const, phase: 'middlegame' as const, evidence: {} };
        const pin = reason({ ply, previous: null }).find((i) => i.kind === 'pins');
        return pin && plain(sentence(pin, { viewer: 'black', level: 'debutant' }));
    };

    it('is told when the piece cannot take the one that pins it', () => {
        expect(pinned('N')).toBe('Ta dame cloue son cavalier f1 sur son roi : il ne peut plus bouger.');
        expect(pinned('R')).toBeUndefined();
    });
});

describe('a mate no one can stop', () => {
    const said = (id: string, viewer: 'white' | 'black') => {
        const context = (goodMoves as unknown as Record<string, Parameters<typeof reason>[0]>)[id]!;
        return plain(comment(context, { viewer, level: 'debutant' }).phrases.join(' '));
    };

    it('comes before everything else, even a queen given up for it', () => {
        expect(said('opera/16.Db8+', 'white')).toBe('Il n’a qu’un coup, Cxb8, et Td8# est mat.');
        expect(said('opera/16.Db8+', 'black')).toBe('Tu n’as qu’un coup, Cxb8, et Td8# est mat.');
    });

    it('is told as a threat when it is ready, move by move when it takes two', () => {
        expect(said('gaspard-capucine/29.Ff6', 'white')).toBe('Tu menaces mat (Td8#), et plus rien ne peut l’empêcher.');
        expect(said('basile-margaux/31…Tc1+', 'black')).toBe('Mat en deux coups, quoi qu’il joue : Re2 Tc2+ Re1 Dxh1#.');
    });

    it('is told rather than what the move takes, once the opponent has it', () => {
        expect(said('opera/16…Cxb8', 'black')).toBe('Il peut mater tout de suite : Td8#.');
        expect(said('opera/16…Cxb8', 'white')).toBe('Tu peux mater tout de suite : Td8#.');
    });
});

describe('the board', () => {
    it('counts an exchange (SEE)', () => {
        // The pawn e5 defended by d6: the knight takes it and is taken back.
        const position = Position.fromFen('4k3/8/3p4/4p3/8/5N2/8/4K3 w - - 0 1');
        expect(see(position, 'f3', 'e5')).toBe(1 - 3);
        // Undefended: a pawn won.
        expect(see(Position.fromFen('4k3/8/8/4p3/8/5N2/8/4K3 w - - 0 1'), 'f3', 'e5')).toBe(1);
    });

    it('sees pins, absolute and relative', () => {
        // The bishop b5 pins the knight c6 on the king e8; the bishop g4 pins the knight f3 on the queen d1.
        const position = Position.fromFen('4k3/8/2n5/1B6/6b1/5N2/8/3QK3 w - - 0 1');
        const black = position.pinsOn('b');
        expect(black).toEqual([expect.objectContaining({ pinner: 'b5', pinned: 'c6', behind: 'e8', absolute: true })]);
        expect(position.pinsOn('w')).toEqual([expect.objectContaining({ pinner: 'g4', pinned: 'f3', behind: 'd1', absolute: false })]);
    });

    it('reads the pawns', () => {
        const structure = pawnStructure(Position.fromFen('4k3/5p2/5p2/8/8/8/P7/4K3 b - - 0 1'), 'b');
        expect(structure.doubled).toEqual([5]);
        expect(structure.isolated).toEqual(expect.arrayContaining(['f7', 'f6']));
        expect(pawnStructure(Position.fromFen('4k3/5p2/5p2/8/8/8/P7/4K3 b - - 0 1'), 'w').passed).toEqual(['a2']);
    });
});

describe('the pedagogy', () => {
    it('reads the level from the rating', () => {
        expect(levelOf(null)).toBe('debutant');
        expect(levelOf(1100)).toBe('debutant');
        expect(levelOf(1455)).toBe('intermediaire');
        expect(levelOf(2000)).toBe('confirme');
    });

    it('does not tell a strong player that a piece develops', () => {
        const develops = reason({ ply: { fen: new Chess().fen(), uci: 'g1f3', class: 'best' as MoveClass, phase: 'opening' } });
        expect(develops.map((i) => i.kind)).toContain('develops');
        expect(select(develops, 'debutant').map((i) => i.kind)).toContain('develops');
        expect(select(develops, 'confirme').map((i) => i.kind)).not.toContain('develops');
    });
});
