import { describe, expect, it } from 'vitest';
import { PlainCoach } from '../../assets/chess/domain/coach/PlainCoach.ts';
import type { ReportPly } from '../../assets/chess/domain/GameReport.ts';
import type { Color, Uci } from '../../assets/chess/domain/types.ts';
import { played, plain, QUESTIONS, sentencesOf, VIEWERS, written } from './answers.ts';
import { faults } from './drawings.ts';
import fixture from './fixtures/partie-a45-differee.json';

/** A review made before the engine's lines were kept with it: the reference game (answers.test.ts), without them. */
const plies = fixture.plies as unknown as Array<ReportPly & { fen: string; uci: Uci }>;
const moves = plies.map(({ fen, uci }) => ({ before: fen, lan: uci }));
const coach = (viewer: Color | null = 'white') => new PlainCoach(plies.map(({ san, cp, mate, best, bestSan, class: of, loss }) => ({ san, cp, mate, best, bestSan, class: of, loss })), moves, viewer);

describe('an older review', () => {
    it('says why with the move it allowed, or that was there to play', () => {
        expect(written(coach().demonstrate(11, 'why'))).toEqual(['[d5] d5 : ton pion d5 attaque son cavalier c6. {d5—c6 (c6)}']);
        expect(written(coach('black').demonstrate(21, 'why'))).toEqual(['[Fxf6] Fxf6 : son fou prend ton cavalier f6. {}']);
        // The queens are traded: his knight takes back.
        expect(written(coach().demonstrate(16, 'why'))).toEqual(['[Cxd7] Cxd7 : son cavalier reprend. {}']);
        // Nothing went wrong: the review keeps nothing to say of it.
        expect(coach().demonstrate(18, 'why')).toBeNull();
    });

    it('gives the better move to the one who erred, and the answer to the other', () => {
        expect(written(coach().demonstrate(14, 'play'))).toEqual(['[↩ Fg5] Fg5 : ton fou g5 cloue son cavalier f6 sur sa tour d8. {g5—d8 (f6)}']);
        expect(coach().demonstrate(14, 'play')!.about).toBe('instead');
        expect(written(coach().demonstrate(21, 'play'))).toEqual(['[Fxf6] Fxf6 : ton fou prend son cavalier f6. Bien vu, tu l’as joué ! {}']);
        expect(coach().demonstrate(21, 'play')!.about).toBe('answer');
        // The best move was played.
        expect(coach().demonstrate(18, 'play')).toBeNull();
    });

    it('says when the move played was nearly as good, whether the other one can be explained or not', () => {
        expect(written(coach().demonstrate(2, 'play'))).toEqual(['[↩ c4] c4 : ton pion c4 vise la case d5. Ton coup était presque aussi bon. {(d5)}']);
        expect(written(coach('black').demonstrate(7, 'play'))).toEqual(['[↩ Ch5] Ch5 était un peu plus précis, mais ton coup était presque aussi bon. {}']);
        expect(plain(coach(null).demonstrate(7, 'play')!.beats[0]!.phrases.join(' '))).toBe('Ch5 était un peu plus précis, mais le coup joué était presque aussi bon.');
    });

    it('« À toi »: the move of the review, and no other', () => {
        expect(written(coach('black').tried(21, 'g4e6'))).toEqual(['[↩ Fe6] Fe6 : ton fou e6 vise la case d5. {e6—d5 (d5)}']);
        expect(coach('black').tried(21, 'a7a6')).toBeNull();
        expect(coach('black').tried(400, 'a7a6')).toBeNull();
    });

    it('never plays more than one move, nor draws what it does not say', () => {
        for (const viewer of [...VIEWERS, null]) {
            for (const question of QUESTIONS) {
                plies.forEach(({ san }, i) => {
                    const answer = coach(viewer).demonstrate(i, question);
                    if (!answer) return;
                    expect(played(answer), san).toHaveLength(1);
                    for (const sentence of sentencesOf(answer)) expect(sentence, san).toMatch(/^\S.{4,128}[.!]$/);
                    if (viewer) for (const { boards, phrases, shapes } of answer.beats) expect(faults({ text: phrases.join(' '), shapes }, boards.at(-1)!.fen), `${san} : ${phrases.join(' ')}`).toEqual([]);
                });
            }
        }
    });
});
