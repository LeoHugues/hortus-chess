import { describe, expect, it } from 'vitest';
import { contextAt } from '../../assets/chess/domain/coach/Commentary.ts';
import { demonstrate, type Question } from '../../assets/chess/domain/coach/Demonstration.ts';
import type { GameCoach } from '../../assets/chess/domain/coach/GameCoach.ts';
import { type Context, reason } from '../../assets/chess/domain/coach/Reasoning.ts';
import { isError } from '../../assets/chess/domain/Review.ts';
import type { Color } from '../../assets/chess/domain/types.ts';
import { COACHES } from '../../assets/chess/domain/coach/Voice.ts';
import { answersOf, played, QUESTIONS, sentencesOf, VIEWERS, written, wrongs } from './answers.ts';
import moments from './fixtures/moments.json';
import { coachOf, LEVELS, plies } from './journeys.ts';

/**
 * « Pourquoi ? » and « Que jouer ? », played out on the board (Demonstration.ts): every sentence read back and checked on the
 * board it is said on, for both players; and, on the reference game, word for word, the answers read and approved.
 */
describe('the answers about a mistake', () => {
    it.each(Object.entries(moments as unknown as Record<string, Context>))('are right on their boards: %s', (_, context) => {
        for (const { asked, wrong } of answersOf(context)) expect(wrong, asked).toEqual([]);
    });
});

describe('a piece given up', () => {
    const about = (id: string, question: Question) => {
        const context = (moments as unknown as Record<string, Context>)[id]!;
        return written(demonstrate(context, reason(context), question, { viewer: context.ply.fen.split(' ')[1] === 'w' ? 'white' : 'black', level: 'debutant' }));
    };

    it('is not told as won when it is given back at once', () => {
        expect(about('ecole-legal/5…Fxd1', 'play')).toEqual(['[↩ dxe5] dxe5 reprend, mais il prendra ton fou g4. {}']);
    });

    it('is a sacrifice when the attack is worth more', () => {
        // Morphy’s: 12…Td8 13.Txd7 Txd7 14.Td1.
        const context: Context = { ply: {
            fen: 'r3kb1r/p2nqppp/5n2/1B2p1B1/4P3/1Q6/PPP2PPP/2KR3R b kq - 1 12', uci: 'a8d8', class: 'excellent', phase: 'middlegame',
            evidence: { best: { moves: ['e7b4', 'g5f6'], cp: 420, mate: null }, reply: { moves: ['d1d7', 'd8d7', 'h1d1', 'e7e6', 'b5d7', 'f6d7', 'b3b8', 'd7b8', 'd1d8'], cp: 560, mate: null } },
        } };
        const answer = demonstrate(context, reason(context), 'play', { viewer: 'white', level: 'debutant' })!;
        expect(written(answer)).toEqual(['[Txd7] Txd7 prend son cavalier. {}', '[Txd7 Td1] S’il reprend (Txd7), Td1 attaque sa tour, clouée sur son roi. C’est un sacrifice : tu donnes ta tour contre un cavalier, mais ton attaque vaut plus. {d1—d7 b5—e8 (d7)}']);
        expect(wrongs(answer, context, 'white')).toEqual([]);
    });
});

describe('the reference game', () => {
    const coaches = Object.fromEntries(VIEWERS.map((viewer) => [viewer, coachOf(viewer, 'debutant')])) as Record<Color, GameCoach>;
    /** The answer about a move: « 9… » for Black's. */
    const asked = (move: string, question: Question, viewer: Color = 'white') => coaches[viewer].demonstrate((parseInt(move) - 1) * 2 + (move.endsWith('…') ? 1 : 0), question);
    const why = (move: string, viewer?: Color) => written(asked(move, 'why', viewer));
    const play = (move: string, viewer?: Color) => written(asked(move, 'play', viewer));

    it.each(COACHES.flatMap((name) => VIEWERS.flatMap((viewer) => LEVELS.map((level) => [name, viewer, level] as const))))('is right from one end to the other: %s, to %s, %s', (name, viewer, level) => {
        const coach = coachOf(viewer, level, { coach: name });
        for (const question of QUESTIONS) {
            plies.forEach(({ san }, i) => {
                const answer = coach.demonstrate(i, question);
                if (answer) expect(wrongs(answer, contextAt(plies, i), viewer), `${san}, ${question} : ${written(answer).join(' ')}`).toEqual([]);
            });
        }
    });

    it('explains every mistake that counts, and says what to play', () => {
        for (const viewer of VIEWERS) {
            plies.forEach((ply, i) => {
                if (!isError(ply.class) || ply.class === 'inaccuracy') return;
                expect(coaches[viewer].demonstrate(i, 'why'), `${ply.san}, why`).not.toBeNull();
                expect(coaches[viewer].demonstrate(i, 'play'), `${ply.san}, play`).not.toBeNull();
            });
        }
    });

    it('goes no further than the idea: four moves at most, two half of the time', () => {
        const lengths = VIEWERS.flatMap((viewer) => QUESTIONS.flatMap((question) => plies.flatMap((_, i) => coaches[viewer].demonstrate(i, question) ?? []))).map((answer) => played(answer).length).sort((a, b) => a - b);
        expect(lengths.length).toBeGreaterThan(80);
        expect(lengths.at(-1)).toBeLessThanOrEqual(4);
        expect(lengths[Math.floor(lengths.length / 2)]).toBeLessThanOrEqual(2);
    });

    it('6…O-O-O: a piece chased is a move lost', () => {
        expect(why('6…')).toEqual(['[d5] d5 attaque son cavalier c6. {d5—c6 (c6)}', '[Ce5] Son cavalier doit fuir : un coup de gagné pour toi. {}']);
        expect(play('6…')).toEqual(['[d5] d5 attaque son cavalier c6. Il doit s’en occuper tout de suite : un coup de gagné pour toi. {d5—c6 (c6)}']);
        expect(why('6…', 'black')).toEqual(['[d5] d5 attaque ton cavalier c6. {d5—c6 (c6)}', '[Ce5] Ton cavalier doit fuir : un coup de perdu pour toi. {}']);
    });

    it('7.Cc3: the chance missed is shown where it was, on the board before the move', () => {
        expect(why('7.')).toEqual(['[↩ d5] d5 attaquait son cavalier c6. {d5—c6 (c6)}', '[Ce5] Son cavalier devait fuir : un coup de gagné pour toi. {}']);
        expect(play('7.')).toEqual(['[↩ d5] d5 attaque son cavalier c6. Il doit s’en occuper tout de suite : un coup de gagné pour toi. À retenir : à chaque coup, regarde les échecs, puis les prises, puis les attaques. {d5—c6 (c6)}']);
        expect(asked('7.', 'why')!.about).toBe('chance');
    });

    it('8.dxe5: the exchange has settled nothing', () => {
        expect(why('8.')).toEqual(['[dxe5] Il reprend, et son pion e5 attaque toujours ton fou f4. {e5—f4 (f4)}', '[Fg5] Ton fou doit fuir quand même : ton échange n’a rien réglé. {}']);
        expect(play('8.')).toEqual(['[↩ Fg5] Fg5 met ton fou à l’abri, et cloue son cavalier f6 sur sa tour d8. {g5—d8 (f6)}']);
        // A stop of the way: its rule has a card of its own.
        expect(coaches.white.moments.find(({ index }) => index === 14)!.rule).toBe('Avant de jouer, demande-toi ce qu’il menace.');
    });

    it('9.Dxd7+: nothing went wrong, there was only better to play', () => {
        expect(why('9.')).toEqual([]);
        expect(play('9.')).toEqual(['[↩ Fg5] Fg5 met ton fou à l’abri, et cloue son cavalier f6 sur sa tour d8. {g5—d8 (f6)}']);
    });

    it('9…Txd7: attacked twice, defended once, and the exchange to its end', () => {
        expect(why('9…')).toEqual(['[Cxe5] Ton cavalier prend son pion, attaqué deux fois et défendu une seule fois. {f4—e5 c6—e5}', '[Cxe5 Fxe5] Il reprend (Cxe5), et tu reprends aussi (Fxe5) : un pion de gagné. {}']);
        expect(play('9…')).toEqual(['[Cxe5] Cxe5 prend son pion, attaqué deux fois et défendu une seule fois : un pion de gagné. Bien vu, tu l’as joué ! {f4—e5 c6—e5}']);
        expect(why('9…', 'black')).toEqual(['[Cxe5] Son cavalier prend ton pion, attaqué deux fois et défendu une seule fois. {f4—e5 c6—e5}', '[Cxe5 Fxe5] Tu reprends (Cxe5), et il reprend aussi (Fxe5) : un pion de perdu. {}']);
        expect(play('9…', 'black')).toEqual(['[↩ Cxd7] Cxd7 reprend avec ton cavalier. {}']);
        expect(coaches.black.moments.find(({ index }) => index === 17)!.rule).toBe('Avant de jouer, demande-toi ce qu’il menace.');
    });

    it('10.Cxe5 !: the threat there was, and how the move answers it', () => {
        expect(why('10.')).toEqual(['[↩] Son pion e5 attaque ton fou f4. {e5→f4 (f4)}', '[Cxe5] Ton cavalier prend ce pion. Tu menaces de prendre son fou g4 (Cxg4). {e5→g4 (g4)}']);
        expect(play('10.')).toEqual([]);
    });

    it('11…Fb4: the defender falls, then what it defended', () => {
        expect(why('11…')).toEqual(['[Fxf6] Ton fou prend son cavalier, le défenseur de son fou g4. {e2—g4 (g4)}', '[gxf6 Fxg4] S’il reprend (gxf6), Fxg4 prend son fou : une pièce de gagnée. {}']);
        expect(play('11…')).toEqual(['[Fxf6] Fxf6 prend son cavalier, le défenseur de son fou g4. {e2—g4 (g4)}', '[gxf6 Fxg4] S’il reprend (gxf6), Fxg4 prend son fou : une pièce de gagnée. Bien vu, tu l’as joué ! {}']);
        expect(why('11…', 'black')).toEqual(['[Fxf6] Son fou prend ton cavalier, le défenseur de ton fou g4. {e2—g4 (g4)}', '[gxf6 Fxg4] Si tu reprends (gxf6), Fxg4 prend ton fou : une pièce de perdue. {}']);
        expect(play('11…', 'black')).toEqual(['[↩ Fe6] Fe6 met ton fou à l’abri. {}']);
    });

    it('12.Fxf6 ! and 13.Fxg4 !: what there was to see, then the move', () => {
        expect(why('12.')).toEqual([
            '[↩] Son cavalier f6 protège son fou g4. {f6—g4 (g4)}',
            '[Fxf6] Ton fou prend son cavalier, le défenseur de son fou g4. {e2—g4 (g4)}',
            '[gxf6 Fxg4] S’il reprend (gxf6), Fxg4 prend son fou : une pièce de gagnée. {}',
        ]);
        expect(why('13.')).toEqual([
            '[↩] Son fou g4 n’est pas défendu. {e2—g4 (g4)}',
            '[Fxg4] Ton fou le prend : une pièce de gagnée. {}',
            '[] Ton fou g4 cloue sa tour d7 sur son roi : elle ne peut plus bouger. {g4—c8 (d7)}',
        ]);
    });

    it('says « bien vu » to the one who found the answer, and to nobody else', () => {
        const praised = (viewer: Color, index: number) => sentencesOf(coaches[viewer].demonstrate(index, 'play') ?? { question: 'play', about: 'answer', beats: [] }).some((sentence) => sentence.startsWith('Bien vu'));
        for (const viewer of VIEWERS) {
            plies.forEach(({ evidence, fen }, i) => {
                const theirs = (fen.split(' ')[1] === 'w' ? 'white' : 'black') !== viewer;
                expect(praised(viewer, i), `${i}, ${viewer}`).toBe(theirs && !!evidence?.reply?.moves.length && plies[i + 1]?.uci === evidence.reply.moves[0]);
            });
        }
    });

    it('gives the rule of a mistake once, on its stop or with what to play, and to the one who made it', () => {
        const taught = (viewer: Color, question: Question) => plies.flatMap((_, i) => (coaches[viewer].demonstrate(i, question)?.beats.some(({ phrases }) => phrases.join(' ').includes('À retenir')) ? [i] : []));
        expect(taught('white', 'why')).toEqual([]);
        expect(taught('white', 'play').every((i) => i % 2 === 0)).toBe(true);
        expect(taught('black', 'play').every((i) => i % 2 === 1)).toBe(true);
        for (const viewer of VIEWERS) {
            const rules = plies.map((_, i) => coaches[viewer].commentAt(i)?.taught).filter((rule) => rule);
            expect(rules.length, viewer).toBeGreaterThan(0);
            expect(new Set(rules).size, viewer).toBe(rules.length);
            const stops = coaches[viewer].moments.map(({ index }) => index);
            expect(taught(viewer, 'play'), viewer).toEqual(plies.flatMap((_, i) => (coaches[viewer].commentAt(i)?.taught && !stops.includes(i) ? [i] : [])));
        }
    });

    it('« À toi »: the move found, or one nearly as good, and what it is for', () => {
        // 11…Fb4 ?: 11…Fe6 was the move; 11…Fxe2 does as well.
        expect(written(coaches.black.tried(21, plies[21]!.evidence!.best!.moves[0]!))).toEqual(['[↩ Fe6] Fe6 met ton fou à l’abri. {}']);
        expect(coaches.black.tried(21, 'a7a6')).toBeNull();
        expect(coaches.black.tried(21, plies[21]!.uci)).toBeNull();
        expect(coaches.black.tried(400, 'a7a6')).toBeNull();
    });
});
