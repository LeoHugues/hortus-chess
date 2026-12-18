/**
 * Where a square is drawn on Chessground's board, as the player sees it (white or black at the bottom): its column
 * and row from the top-left corner, and back. The effects drawn over the board (MoveEffects, DragFeel,
 * IllegalFeedback) all place themselves with it.
 */
export type Orientation = 'white' | 'black';

/** The column (0 on the left) and row (0 at the top) of a square ("e4"). */
export function cell(square: string, orientation: Orientation): { col: number; row: number } {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]) - 1;
    return orientation === 'white' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank };
}

/** The centre of a square, in pixels from the board's top-left corner, for squares of `size` pixels. */
export function centreOf(square: string, orientation: Orientation, size: number): { x: number; y: number } {
    const { col, row } = cell(square, orientation);
    return { x: (col + 0.5) * size, y: (row + 0.5) * size };
}

/** The square at a column and row, or null off the board. */
export function squareAt(col: number, row: number, orientation: Orientation): string | null {
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    const white = orientation === 'white';
    return String.fromCharCode(97 + (white ? col : 7 - col)) + String(white ? 8 - row : row + 1);
}
