import * as Raw from './ClassicalEval.ts';

/**
 * The concepts of a position, as Stockfish's classical evaluation splits it (its « eval » table): the
 * same split the concept-guided commentary uses (Kim et al., NAACL 2025). Each is White's edge minus
 * Black's, in pawns, the middlegame and endgame values blended by the phase as Stockfish does.
 */
export const CONCEPTS = ['material', 'imbalance', 'pawns', 'pieces', 'mobility', 'threats', 'passed', 'space', 'king'] as const;
export type Concept = (typeof CONCEPTS)[number];
export type ConceptTerms = Record<Concept, number>;

/** Stockfish's endgame pawn: its units to pawns. */
const PAWN = 208;

/** A position of the classical evaluation (ClassicalEval.ts): its board, castling, en passant, side to move. */
type Pos = { readonly b: string[][] };
type Term = (pos: Pos) => number;

/** The terms used here, typed (the generated module is not). */
const Classical = Raw as unknown as {
    parseFEN(fen: string): Pos;
    colorflip(pos: Pos): Pos;
    phase: Term;
    imbalance_total: Term;
    space: Term;
} & Record<'piece_value_mg' | 'piece_value_eg' | 'pawns_mg' | 'pawns_eg' | 'pieces_mg' | 'pieces_eg' | 'mobility_mg' | 'mobility_eg'
    | 'threats_mg' | 'threats_eg' | 'passed_mg' | 'passed_eg' | 'king_mg' | 'king_eg', Term>;

/** The terms already computed: a review reads the same positions several times (about 40 ms each). */
const known = new Map<string, ConceptTerms>();
const KNOWN_MAX = 256;

export function conceptTerms(fen: string): ConceptTerms {
    const placement = fen.split(' ').slice(0, 4).join(' ');
    const cached = known.get(placement);
    if (cached) return cached;
    const terms = Object.freeze(computeTerms(fen));
    if (known.size >= KNOWN_MAX) known.delete(known.keys().next().value!);
    known.set(placement, terms);
    return terms;
}

function computeTerms(fen: string): ConceptTerms {
    const pos = Classical.parseFEN(fen);
    const flipped = Classical.colorflip(pos);
    const p = Classical.phase(pos);
    const side = (f: Term) => f(pos) - f(flipped);
    const blend = (mg: number, eg: number) => (mg * p + eg * (128 - p)) / 128 / PAWN;
    const both = (mg: Term, eg: Term) => blend(side(mg), side(eg));
    const imbalance = Classical.imbalance_total(pos);
    return {
        // The pieces' values alone: their squares (the « psqt ») are a matter of placement, not material.
        material: both(Classical.piece_value_mg, Classical.piece_value_eg),
        imbalance: blend(imbalance, imbalance),
        pawns: both(Classical.pawns_mg, Classical.pawns_eg),
        pieces: both(Classical.pieces_mg, Classical.pieces_eg),
        mobility: both(Classical.mobility_mg, Classical.mobility_eg),
        threats: both(Classical.threats_mg, Classical.threats_eg),
        passed: both(Classical.passed_mg, Classical.passed_eg),
        space: blend(side(Classical.space), 0),
        king: both(Classical.king_mg, Classical.king_eg),
    };
}
