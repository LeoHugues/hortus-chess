/** The CSS classes of a piece drawn with the board's own set (chessground's cburnett pieces). */
const NAMES: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

export function pieceClass(letter: string): string {
    const color = letter === letter.toUpperCase() ? 'white' : 'black';
    return `${color} ${NAMES[letter.toLowerCase()] ?? 'pawn'}`;
}
