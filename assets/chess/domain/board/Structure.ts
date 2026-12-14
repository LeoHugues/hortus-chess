import type { Square } from '../types.ts';
import { fileOf, other, type Position, rankOf, type Side, squareAt } from './Position.ts';

/**
 * The quiet side of a position, the one a coach names once the tactics are over: the pawns (doubled,
 * isolated, passed, islands), the shelter of the king, the development, the bishop pair, the open
 * files. The definitions are the usual ones (Chess Programming Wiki, « Pawn Structure » and « King
 * Safety »): nothing here is invented, only counted.
 */
export interface PawnStructure {
    /** The files (0–7) where the side has two pawns or more. */
    doubled: number[];
    /** The pawns with no pawn of their own on the files beside. */
    isolated: Square[];
    /** The pawns no enemy pawn can stop (none ahead on their file or the files beside). */
    passed: Square[];
    /** The groups of pawns on neighbouring files. */
    islands: number;
}

export interface KingShelter {
    king: Square | null;
    castled: boolean;
    /** The pawns of the side on the three files of the king, one or two ranks ahead of it. */
    shield: number;
    /** The files around the king with no pawn of the side (open or half-open toward it). */
    openFiles: number[];
}

export interface Structure {
    pawns: Record<Side, PawnStructure>;
    king: Record<Side, KingShelter>;
    /** The knights and bishops still on their first squares. */
    undeveloped: Record<Side, Square[]>;
    bishopPair: Record<Side, boolean>;
    /** The files with no pawn at all. */
    openFiles: number[];
}

const forward = (side: Side) => (side === 'w' ? 1 : -1);

function pawnsOf(position: Position, side: Side): Square[] {
    return position.all(side).filter(([, p]) => p.role === 'p').map(([s]) => s);
}

export function pawnStructure(position: Position, side: Side): PawnStructure {
    const mine = pawnsOf(position, side);
    const theirs = pawnsOf(position, other(side));
    const files = new Map<number, number>();
    for (const square of mine) files.set(fileOf(square), (files.get(fileOf(square)) ?? 0) + 1);
    const doubled = [...files].filter(([, n]) => n > 1).map(([f]) => f).sort((a, b) => a - b);
    const isolated = mine.filter((s) => !files.has(fileOf(s) - 1) && !files.has(fileOf(s) + 1));
    const passed = mine.filter((s) => !theirs.some((t) => Math.abs(fileOf(t) - fileOf(s)) <= 1 && (rankOf(t) - rankOf(s)) * forward(side) > 0));
    let islands = 0;
    for (let f = 0; f < 8; f++) if (files.has(f) && !files.has(f - 1)) islands++;
    return { doubled, isolated: isolated.sort(), passed: passed.sort(), islands };
}

export function kingShelter(position: Position, side: Side): KingShelter {
    const king = position.king(side);
    if (!king) return { king, castled: false, shield: 0, openFiles: [] };
    const home = side === 'w' ? 0 : 7;
    const castled = rankOf(king) === home && (fileOf(king) >= 6 || fileOf(king) <= 2);
    let shield = 0;
    const openFiles: number[] = [];
    for (let f = fileOf(king) - 1; f <= fileOf(king) + 1; f++) {
        if (f < 0 || f > 7) continue;
        let hasPawn = false;
        for (let r = 0; r < 8; r++) {
            const piece = position.at(squareAt(f, r)!);
            if (piece?.role === 'p' && piece.side === side) {
                hasPawn = true;
                const ahead = (r - rankOf(king)) * forward(side);
                if (ahead === 1 || ahead === 2) shield++;
            }
        }
        if (!hasPawn) openFiles.push(f);
    }
    return { king, castled, shield, openFiles };
}

const MINOR_HOMES: Record<Side, Square[]> = { w: ['b1', 'g1', 'c1', 'f1'], b: ['b8', 'g8', 'c8', 'f8'] };

export function structure(position: Position): Structure {
    const sides: Side[] = ['w', 'b'];
    const by = <T>(f: (side: Side) => T) => Object.fromEntries(sides.map((s) => [s, f(s)])) as Record<Side, T>;
    const pawnFiles = new Set(position.all().filter(([, p]) => p.role === 'p').map(([s]) => fileOf(s)));
    return {
        pawns: by((s) => pawnStructure(position, s)),
        king: by((s) => kingShelter(position, s)),
        undeveloped: by((s) => MINOR_HOMES[s].filter((sq) => {
            const piece = position.at(sq);
            return piece?.side === s && (piece.role === 'n' || piece.role === 'b');
        })),
        bishopPair: by((s) => position.all(s).filter(([, p]) => p.role === 'b').length >= 2),
        openFiles: [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => !pawnFiles.has(f)),
    };
}

export const FILE_NAMES = 'abcdefgh';
