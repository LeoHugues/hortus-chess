/** The shared vocabulary of the chess code. */
export type Color = 'white' | 'black';
export type Square = string; // "e4"
export type Uci = string; // "e2e4", "e7e8q"

export interface ParsedUci {
    from: Square;
    to: Square;
    promotion?: 'q' | 'r' | 'b' | 'n';
}

/** An engine evaluation, from the point of view of the side to move unless said otherwise. */
export interface Evaluation {
    cp: number | null;
    mate: number | null;
    depth: number;
    pv: Uci[];
}

export const opposite = (color: Color): Color => (color === 'white' ? 'black' : 'white');

export const colorOfTurn = (turn: 'w' | 'b'): Color => (turn === 'w' ? 'white' : 'black');

export function parseUci(uci: Uci): ParsedUci {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) {
        throw new Error(`Not a UCI move: ${uci}`);
    }
    const promotion = uci[4] as ParsedUci['promotion'] | undefined;
    return promotion ? { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion } : { from: uci.slice(0, 2), to: uci.slice(2, 4) };
}

export const toUci = (move: { from: string; to: string; promotion?: string | undefined }): Uci =>
    move.from + move.to + (move.promotion ?? '');

/** The side to move, read from a FEN. */
export const turnOf = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'black' : 'white');
