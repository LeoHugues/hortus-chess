import { describe, expect, it } from 'vitest';
import { demonstrate, type Question } from '../../assets/chess/domain/coach/Demonstration.ts';
import type { ProbeLine } from '../../assets/chess/domain/coach/Evidence.ts';
import { lessonOf, ruleOf } from '../../assets/chess/domain/coach/Lessons.ts';
import { type Context, type PlyInput, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import type { Color } from '../../assets/chess/domain/types.ts';
import type { MoveClass } from '../../assets/chess/domain/Review.ts';
import { written, wrongs } from './answers.ts';
import moments from './fixtures/moments.json';

/** The end of the game, where there is no piece to win: a stalemate, a king in front of a pawn, a pawn that becomes a queen. */
const line = (moves: string, cp: number | null = null, mate: number | null = null): ProbeLine => ({ moves: moves.split(' ').filter(Boolean), cp, mate });
const ply = (fen: string, uci: string, cls: MoveClass, best: ProbeLine, reply: ProbeLine, threat?: ProbeLine): PlyInput => ({ fen, uci, class: cls, phase: 'endgame', evidence: { best, reply, ...(threat ? { threat } : {}) } });

/** An answer, right on its boards, as it is played and said to White. */
const asked = (context: Context, question: Question, viewer: Color = 'white'): string[] => {
    const answer = demonstrate(context, reason(context), question, { viewer, level: 'debutant' });
    if (answer) expect(wrongs(answer, context, viewer), written(answer).join(' ')).toEqual([]);
    return written(answer);
};
const moment = (id: string) => (moments as unknown as Record<string, Context>)[id]!;

describe('a game drawn', () => {
    it('a stalemate: the squares the king no longer has', () => {
        expect(asked(moment('ecole-pat/1.Dg6'), 'why')).toEqual(['[] Son roi ne peut aller nulle part : ta dame garde g7, g8 et h7. Il n’est pas en échec : c’est pat, partie nulle. {(g7) (h7) (g8) g6—h7 g6—g8}']);
        expect(asked(moment('ecole-pat/1.Dg6'), 'play')).toEqual(['[↩ Dg7#] Dg7# : son roi est en échec, et il ne peut pas prendre ta dame, que ton roi protège. C’est mat. {g7—h8 (h8)}']);
        // The game is over: there is nothing to answer.
        expect(asked(moment('ecole-pat/1.Dg6'), 'play', 'black')).toEqual([]);
    });

    it('the opposition: the king that comes in front of the pawn', () => {
        expect(asked(moment('ecole-opposition/1.e5'), 'why')).toEqual(['[Re7] Re7 : son roi se met devant ton pion e5, et lui barre la route. La partie est nulle. {e5—e7 (e7)}']);
        expect(asked(moment('ecole-opposition/1.e5'), 'play')).toEqual(['[↩ Rd6] Rd6 : ton roi passe devant ton pion e4, et lui ouvre la route. {(e4)}']);
    });

    it('nothing left to mate with', () => {
        const knight: Context = { ply: ply('8/P7/8/8/8/2k5/8/K7 w - - 0 1', 'a7a8n', 'blunder', line('a7a8q c3b3', null, 9), line('', 0)) };
        expect(asked(knight, 'why')).toEqual(['[] Il ne reste plus assez de pièces pour faire mat : partie nulle. {}']);
        expect(asked(knight, 'play')).toEqual(['[↩ a8=D] a8=D : ton pion devient une dame. {}']);
    });
});

describe('a pawn that becomes a queen', () => {
    it('played: one square to go, then the queen', () => {
        const context: Context = { ply: ply('5k2/P7/8/8/8/8/5PPP/6K1 w - - 0 1', 'a7a8q', 'best', line('a7a8q f8e7 a8b7', 900), line('f8e7 a8b7', 900)) };
        expect(asked(context, 'why')).toEqual(['[↩] Ton pion a7 n’a plus qu’une case à franchir. {a7—a8 (a7)}', '[a8=D+] a8=D+ : ton pion devient une dame. {}']);
    });

    it('taken at once, and taken back: what she has cost', () => {
        const context: Context = { ply: ply('1r4k1/P7/8/8/8/8/5PPP/R5K1 w - - 0 1', 'a7a8q', 'best', line('a7a8q b8a8 a1a8', 500), line('b8a8 a1a8', 500)) };
        expect(asked(context, 'why').at(-1)).toBe('[Txa8 Txa8+] Il prend cette dame (Txa8), et tu reprends (Txa8+) : tu gagnes une tour contre un pion. {}');
        expect(asked(context, 'why', 'black').at(-1)).toBe('[Txa8 Txa8+] Tu prends cette dame (Txa8), et il reprend (Txa8+) : tu perds ta tour contre un pion. {}');
    });

    it('missed: there was nothing plainer to see, whatever else the move has lost', () => {
        const context: Context = { ply: ply('6k1/P7/8/8/8/8/1r3PPP/6K1 w - - 0 1', 'h2h3', 'blunder', line('a7a8q g8g7 a8d5', 900), line('b2a2 g1h2 a2a7', -500)) };
        expect(asked(context, 'why')).toEqual(['[↩ a8=D+] a8=D+ : ton pion devenait une dame. {}']);
        expect(asked(context, 'play')).toEqual(['[↩ a8=D+] a8=D+ : ton pion devient une dame. {}']);
    });

    it('let through: what it does, and what stopped it', () => {
        const context: Context = { ply: ply('6k1/P7/8/8/8/8/1r3PPP/6K1 b - - 0 1', 'g8g7', 'blunder', line('b2a2', -500), line('a7a8q g7g6 a8d5', 900)) };
        expect(asked(context, 'why', 'black')).toEqual(['[a8=D] a8=D : son pion devient une dame. {}']);
        expect(asked(context, 'play', 'black')).toEqual(['[↩ Ta2] Avec Ta2, s’il joue a8=D+, Txa8 prend cette dame. {a7→a8 a2→a8}']);
        expect(asked(context, 'play')).toEqual(['[a8=D] a8=D : ton pion devient une dame. {}']);
        // The habit that was missing, each coach's way.
        const mistake = reason(context).find(({ kind }) => kind === 'mistake')!.mistake!;
        expect(lessonOf(mistake)).toBe('passer');
        expect((['michel', 'vera'] as const).map((coach) => ruleOf(mistake, { viewer: 'black', level: 'debutant', coach }))).toEqual(['Un de ses pions file au bout ? Mets une pièce devant.', 'Un de ses pions peut-il aller au bout ? Mets-toi devant.']);
    });

    it('stopped: the threat there was, and how the move answers it', () => {
        const previous = ply('6k1/8/P7/8/8/8/1r3PPP/6K1 w - - 0 1', 'a6a7', 'good', line('a6a7', -500), line('b2a2 h2h3 a2a7', -500), line('a7a8q g8g7 a8d5', 900));
        const context: Context = { previous, ply: ply('6k1/P7/8/8/8/8/1r3PPP/6K1 b - - 0 1', 'b2a2', 'best', line('b2a2 h2h3 a2a7', -500), line('h2h3 a2a7', -500)) };
        expect(asked(context, 'why', 'black')).toEqual(['[↩] Son pion a7 va devenir une dame. {a7→a8}', '[Ta2] Maintenant, s’il joue a8=D+, Txa8 prend cette dame. {a7→a8 a2→a8}']);
    });

    it('by a capture: the piece it takes counts as well', () => {
        const context: Context = { ply: ply('r5k1/1P6/8/8/8/8/5PPP/6K1 w - - 0 1', 'h2h3', 'miss', line('b7a8q g8g7 a8d5', 900), line('a8b8 g1h2 b8b7', -500)) };
        expect(asked(context, 'why')).toEqual(['[↩] Sa tour a8 n’était pas défendue. {b7—a8 (a8)}', '[bxa8=D+] Ton pion la prenait, et devenait une dame : tu gagnais une tour. {}']);
        expect(asked(context, 'play')).toEqual(['[↩ bxa8=D+] bxa8=D+ prend sa tour, que rien ne défend, et ton pion devient une dame : une tour de gagnée. {}']);
    });

    it('taken as soon as it is made: a pawn won, not a queen', () => {
        const previous = ply('1r4k1/P7/8/8/8/8/5PPP/6K1 w - - 0 1', 'a7a8q', 'blunder', line('g1f1', -300), line('b8a8 g2g3', -500), line('a8b8', 900));
        const context: Context = { previous, ply: ply('Qr4k1/8/8/8/8/8/5PPP/6K1 b - - 0 1', 'b8a8', 'best', line('b8a8 g2g3 g8g7', -500), line('g2g3 g8g7', -500)) };
        expect(asked(context, 'why', 'black')).toEqual(['[↩] Son pion vient de devenir une dame en a8. {b8—a8 (a8)}', '[Txa8] Ta tour la prend : un pion de gagné. {}']);
    });

    it('a knight rather than a queen, when it strikes two pieces', () => {
        const context: Context = { ply: ply('8/3q1P1k/8/8/8/8/5PPP/6K1 w - - 0 1', 'f7f8q', 'miss', line('f7f8n h7g7 f8d7 g7f7 d7e5', 300), line('d7d1 g1h2', -200)) };
        expect(asked(context, 'play')).toEqual(['[↩ f8=C+] f8=C+ : ton pion devient un cavalier, et attaque son roi et sa dame en même temps. Tu gagnes la dame. {f8—h7 f8—d7 (h7) (d7)}']);
    });
});
