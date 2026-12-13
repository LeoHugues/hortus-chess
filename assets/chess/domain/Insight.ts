import { Chess } from 'chess.js';
import type { Color, Square, Uci } from './types.ts';

/**
 * What a move does on the board, told the way a coach shows it with his fingers: the squares it aims at,
 * the pieces it attacks or protects, the line it opens, the fork, the skewer, the pin, the check. Read
 * from the position alone (no engine): the engine says how good a move is, this says why.
 *
 * Each idea gives shapes to draw (ui/BoardArrows.ts) and a short French sentence for Michel. The colours
 * are a code, the same on every board of the app:
 *   - best (green): the move that should have been played;
 *   - idea (blue): what the move played does (aims, protects, opens);
 *   - threat (red): what is attacked or in danger, and the check;
 *   - reply (orange): the answer that punishes a mistake.
 */
export type InsightTone = 'best' | 'idea' | 'threat' | 'reply';

export interface InsightArrow {
    kind: 'arrow';
    from: Square;
    to: Square;
    tone: InsightTone;
    /** A move not played (an idea, a threat to come): drawn dashed. */
    dashed?: boolean;
}

export interface InsightSquare {
    kind: 'square';
    square: Square;
    tone: InsightTone;
}

export type InsightShape = InsightArrow | InsightSquare;

export type MotifKind = 'mate' | 'check' | 'fork' | 'skewer' | 'pin' | 'discovered' | 'threat' | 'capture' | 'defends' | 'opens' | 'center' | 'castle' | 'develops' | 'promotes';

export interface Motif {
    kind: MotifKind;
    priority: number;
    phrase: string;
    shapes: InsightShape[];
}

export interface Insight {
    motifs: Motif[];
    shapes: InsightShape[];
    phrases: string[];
}

type Role = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
type Side = 'w' | 'b';
interface Piece {
    role: Role;
    side: Side;
}
type Board = Map<Square, Piece>;

const VALUE: Record<Role, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NOUN: Record<Role, string> = { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' };
const FEMININE: ReadonlySet<Role> = new Set<Role>(['r', 'q']);
const CENTER: readonly Square[] = ['d4', 'e4', 'd5', 'e5'];
const ROOK_DIRS: ReadonlyArray<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS: ReadonlyArray<[number, number]> = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const KNIGHT_JUMPS: ReadonlyArray<[number, number]> = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_STEPS: ReadonlyArray<[number, number]> = [...ROOK_DIRS, ...BISHOP_DIRS];

/** How many arrows a board carries at most: beyond, nobody reads them. */
const MAX_ARROWS = 3;

// —— The board ——

const fileOf = (square: Square) => square.charCodeAt(0) - 97;
const rankOf = (square: Square) => Number(square[1]) - 1;
const at = (file: number, rank: number): Square | null => (file < 0 || file > 7 || rank < 0 || rank > 7 ? null : String.fromCharCode(97 + file) + String(rank + 1));

function readBoard(chess: Chess): Board {
    const board: Board = new Map();
    for (const row of chess.board()) {
        for (const cell of row) {
            if (cell) board.set(cell.square, { role: cell.type as Role, side: cell.color as Side });
        }
    }
    return board;
}

function directions(role: Role): ReadonlyArray<[number, number]> {
    return role === 'b' ? BISHOP_DIRS : role === 'r' ? ROOK_DIRS : role === 'q' ? KING_STEPS : [];
}

/** The squares a piece attacks (protects, when one of its own stands there). */
function attacks(board: Board, square: Square): Square[] {
    const piece = board.get(square);
    if (!piece) return [];
    const f = fileOf(square);
    const r = rankOf(square);
    const out: Square[] = [];
    if (piece.role === 'p') {
        const dr = piece.side === 'w' ? 1 : -1;
        for (const df of [-1, 1]) {
            const s = at(f + df, r + dr);
            if (s) out.push(s);
        }
    } else if (piece.role === 'n' || piece.role === 'k') {
        for (const [df, dr] of piece.role === 'n' ? KNIGHT_JUMPS : KING_STEPS) {
            const s = at(f + df, r + dr);
            if (s) out.push(s);
        }
    } else {
        for (const [df, dr] of directions(piece.role)) {
            for (let i = 1; i < 8; i++) {
                const s = at(f + df * i, r + dr * i);
                if (!s) break;
                out.push(s);
                if (board.has(s)) break;
            }
        }
    }
    return out;
}

/** The squares of the pieces of a side that attack a square. */
function attackersOf(board: Board, square: Square, side: Side): Square[] {
    const out: Square[] = [];
    for (const [from, piece] of board) {
        if (piece.side === side && attacks(board, from).includes(square)) out.push(from);
    }
    return out;
}

/** Whether a piece can be taken with profit: attacked and not defended, or attacked by something cheaper. */
function isHanging(board: Board, square: Square): boolean {
    const piece = board.get(square);
    if (!piece) return false;
    const enemy: Side = piece.side === 'w' ? 'b' : 'w';
    const attackers = attackersOf(board, square, enemy);
    if (attackers.length === 0) return false;
    if (attackersOf(board, square, piece.side).length === 0) return true;
    return Math.min(...attackers.map((s) => VALUE[board.get(s)!.role])) < VALUE[piece.role];
}

// —— The words ——

/**
 * "ton fou f4", "sa dame", "le pion e6": a piece named for the player who reads (viewer), the pieces
 * standing out by their square (the queen and the king go without).
 */
function nameOf(piece: Piece, square: Square, viewer: Color | null): string {
    const feminine = FEMININE.has(piece.role);
    const mine = viewer !== null && (piece.side === 'w') === (viewer === 'white');
    const det = viewer === null ? (feminine ? 'la' : 'le') : mine ? (feminine ? 'ta' : 'ton') : feminine ? 'sa' : 'son';
    const where = piece.role === 'q' || piece.role === 'k' ? '' : ` ${square}`;
    return `${det} ${NOUN[piece.role]}${where}`;
}

/** "du fou f8", "de la dame", "de ton fou". */
function ofName(name: string): string {
    if (name.startsWith('le ')) return `du ${name.slice(3)}`;
    if (name.startsWith('la ')) return `de la ${name.slice(3)}`;
    return `de ${name}`;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const tone = (kind: InsightTone, text: string) => `<b class="tone-${kind}">${text}</b>`;
const list = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`);

// —— Reading a move ——

export interface ExplainOptions {
    /** The player who reads (Michel says « ton fou », « son cavalier »), or null for « le fou ». */
    viewer?: Color | null;
    /** The move is an idea, not played: its arrows are dashed. */
    hypothetical?: boolean;
}

/**
 * The ideas of a move, the strongest first.
 * @param fen the position before the move
 */
export function explainMove(fen: string, uci: Uci, options: ExplainOptions = {}): Insight {
    const viewer = options.viewer ?? null;
    const before = new Chess(fen);
    let move;
    try {
        move = before.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
        return { motifs: [], shapes: [], phrases: [] };
    }
    const after = new Chess(move.after);
    const b0 = readBoard(new Chess(fen));
    const b1 = readBoard(after);
    const side = move.color as Side;
    const enemy: Side = side === 'w' ? 'b' : 'w';
    const to = move.to;
    const piece = b1.get(to)!;
    const me = nameOf(piece, to, viewer);
    const motifs: Motif[] = [];
    const dashed = options.hypothetical ?? false;
    const arrow = (from: Square, dest: Square, kind: InsightTone): InsightArrow => ({ kind: 'arrow', from, to: dest, tone: kind, ...(dashed ? { dashed } : {}) });
    const mark = (square: Square, kind: InsightTone): InsightSquare => ({ kind: 'square', square, tone: kind });
    const attackedBefore = new Set(b0.get(move.from) ? attacks(b0, move.from) : []);
    const attackedNow = attacks(b1, to);
    const kingSquare = [...b1].find(([, p]) => p.side === enemy && p.role === 'k')?.[0] ?? null;

    // Mate and check.
    if (after.isCheckmate()) {
        motifs.push({ kind: 'mate', priority: 100, phrase: `${tone('threat', 'Échec et mat')} !`, shapes: kingSquare ? [mark(kingSquare, 'threat')] : [] });
    } else if (after.inCheck() && kingSquare) {
        const checkers = attackersOf(b1, kingSquare, side);
        const discovered = !checkers.includes(to);
        motifs.push({
            kind: 'check',
            priority: 90,
            phrase: discovered ? `${tone('threat', 'Échec à la découverte')} !` : checkers.length > 1 ? `${tone('threat', 'Échec double')} !` : `${capital(me)} donne ${tone('threat', 'échec')}.`,
            shapes: [...checkers.map((s) => arrow(s, kingSquare, 'threat')), mark(kingSquare, 'threat')],
        });
    }

    // What the piece attacks from its new square: a fork, or one threat.
    const targets = attackedNow.filter((s) => {
        const target = b1.get(s);
        if (!target || target.side !== enemy || target.role === 'k' || s === to) return false;
        if (attackedBefore.has(s) && move.from !== to && b0.get(s)?.role === target.role) return false;
        return VALUE[target.role] > VALUE[piece.role] || attackersOf(b1, s, enemy).length === 0;
    });
    const inCheck = after.inCheck() && kingSquare !== null && attackersOf(b1, kingSquare, side).includes(to);

    // Lines through a first piece to a second: the skewer and the pin.
    const lined = new Set<Square>();
    if (['b', 'r', 'q'].includes(piece.role)) {
        for (const [df, dr] of directions(piece.role)) {
            let first: Square | null = null;
            for (let i = 1; i < 8; i++) {
                const s = at(fileOf(to) + df * i, rankOf(to) + dr * i);
                if (!s) break;
                const p = b1.get(s);
                if (!p) continue;
                if (first === null) {
                    if (p.side !== enemy) break;
                    first = s;
                    continue;
                }
                if (p.side !== enemy) break;
                const front = b1.get(first)!;
                if ((front.role === 'k' || (VALUE[front.role] > VALUE[p.role] && VALUE[front.role] >= VALUE[piece.role])) && p.role !== 'p') {
                    lined.add(first);
                    motifs.push({
                        kind: 'skewer',
                        priority: 82,
                        phrase: `${tone('threat', 'Enfilade')} : ${me} traverse ${nameOf(front, first, viewer)} jusqu’à ${nameOf(p, s, viewer)}.`,
                        shapes: [arrow(to, s, 'threat'), mark(first, 'threat'), mark(s, 'threat')],
                    });
                } else if (VALUE[p.role] > VALUE[front.role] && (p.role === 'k' || p.role === 'q' || (p.role === 'r' && VALUE[front.role] < 5)) && front.role !== 'p') {
                    lined.add(first);
                    motifs.push({
                        kind: 'pin',
                        priority: 70,
                        phrase: `${capital(me)} ${tone('threat', 'cloue')} ${nameOf(front, first, viewer)} sur ${nameOf(p, s, viewer)}.`,
                        shapes: [arrow(to, s, 'threat'), mark(first, 'threat')],
                    });
                }
                break;
            }
        }
    }

    const threats = targets.filter((s) => !lined.has(s)).sort((a, b) => VALUE[b1.get(b)!.role] - VALUE[b1.get(a)!.role]);
    if (threats.length + (inCheck ? 1 : 0) >= 2 && threats.length >= 1 && VALUE[b1.get(threats[0]!)!.role] >= 3) {
        const forked = (inCheck ? ['le roi'] : []).concat(threats.slice(0, 2).map((s) => nameOf(b1.get(s)!, s, viewer)));
        motifs.push({
            kind: 'fork',
            priority: 85,
            phrase: `${tone('threat', 'Fourchette')} : ${me} attaque ${list(forked)}.`,
            shapes: threats.slice(0, 2).flatMap((s) => [arrow(to, s, 'threat'), mark(s, 'threat')]),
        });
    } else if (threats.length >= 1) {
        const s = threats[0]!;
        const target = b1.get(s)!;
        const free = attackersOf(b1, s, enemy).length === 0;
        motifs.push({
            kind: 'threat',
            priority: 50 + VALUE[target.role] * 2,
            phrase: `${capital(me)} ${tone('threat', 'attaque')} ${nameOf(target, s, viewer)}${free ? ', qui n’est pas défendu' + (FEMININE.has(target.role) ? 'e' : '') : ''}.`,
            shapes: [arrow(to, s, 'threat'), mark(s, 'threat')],
        });
    }

    const castles = move.flags.includes('k') || move.flags.includes('q');
    // Lines that the piece leaving its square opens: an attack revealed, or a bishop set free.
    let opened: { slider: Square; far: Square; count: number } | null = null;
    for (const [square, slider] of b1) {
        if (slider.side !== side || square === to || !['b', 'r', 'q'].includes(slider.role)) continue;
        const was = new Set(attacks(b0, square));
        const fresh = attacks(b1, square).filter((s) => !was.has(s));
        if (fresh.length === 0) continue;
        const revealed = fresh.filter((s) => {
            const target = b1.get(s);
            return target && target.side === enemy && target.role !== 'k' && (VALUE[target.role] > VALUE[slider.role] || attackersOf(b1, s, enemy).length === 0);
        });
        if (revealed.length) {
            const s = revealed[0]!;
            motifs.push({
                kind: 'discovered',
                priority: 75,
                phrase: `En quittant ${move.from}, ${me.replace(/ [a-h][1-8]$/, '')} découvre ${nameOf(slider, square, viewer)}, qui ${tone('threat', 'attaque')} ${nameOf(b1.get(s)!, s, viewer)}.`,
                shapes: [arrow(square, s, 'threat'), mark(s, 'threat')],
            });
            continue;
        }
        if (castles || slider.role === 'q') continue;
        const along = slider.role === 'b' ? fresh : fresh.filter((s) => fileOf(s) === fileOf(square));
        if (along.length < 2) continue;
        const distance = (s: Square) => Math.max(Math.abs(fileOf(s) - fileOf(square)), Math.abs(rankOf(s) - rankOf(square)));
        const far = along.reduce((best, s) => (distance(s) > distance(best) ? s : best), along[0]!);
        if (!opened || along.length > opened.count) opened = { slider: square, far, count: along.length };
    }
    if (opened && opened.count >= 2) {
        const slider = b1.get(opened.slider)!;
        const diagonal = fileOf(opened.far) !== fileOf(opened.slider) && rankOf(opened.far) !== rankOf(opened.slider);
        const line = diagonal ? 'la diagonale' : fileOf(opened.far) === fileOf(opened.slider) ? 'la colonne' : 'la rangée';
        motifs.push({
            kind: 'opens',
            priority: 30,
            phrase: `${capital(me)} ${tone('idea', `ouvre ${line}`)} ${ofName(nameOf(slider, opened.slider, viewer))}.`,
            shapes: [arrow(opened.slider, opened.far, 'idea')],
        });
    }

    // What it protects: one of its own under attack.
    const protectedNow = attackedNow.filter((s) => {
        const friend = b1.get(s);
        return friend && friend.side === side && friend.role !== 'k' && !attackedBefore.has(s) && attackersOf(b1, s, enemy).length > 0;
    }).sort((a, b) => VALUE[b1.get(b)!.role] - VALUE[b1.get(a)!.role]);
    if (protectedNow.length) {
        const s = protectedNow[0]!;
        motifs.push({
            kind: 'defends',
            priority: 35 + VALUE[b1.get(s)!.role],
            phrase: `${capital(me)} ${tone('idea', 'protège')} ${nameOf(b1.get(s)!, s, viewer)}.`,
            shapes: [arrow(to, s, 'idea')],
        });
    }

    // The centre, in the opening: the squares aimed at, the pawn that takes its place there.
    const opening = Number(fen.split(' ')[5] ?? 1) <= 12;
    if (opening && !castles && ['p', 'n', 'b'].includes(piece.role)) {
        const aimed = attackedNow.filter((s) => CENTER.includes(s) && b1.get(s)?.side !== side && !attackedBefore.has(s));
        const occupies = piece.role === 'p' && CENTER.includes(to);
        if (aimed.length || occupies) {
            const what = occupies ? `${tone('idea', 'occupe le centre')}${aimed.length ? ` et vise ${list(aimed)}` : ''}` : aimed.length > 1 ? `${tone('idea', 'vise le centre')} (${list(aimed)})` : `${tone('idea', 'vise la case')} ${aimed[0]}`;
            motifs.push({
                kind: 'center',
                priority: 25,
                phrase: `${capital(me)} ${what}.`,
                shapes: [...(occupies ? [mark(to, 'idea')] : []), ...aimed.slice(0, 2).map((s) => arrow(to, s, 'idea'))],
            });
        }
    }

    if (castles) {
        motifs.push({ kind: 'castle', priority: 20, phrase: `Le roi ${tone('idea', 'se met à l’abri')} et la tour entre en jeu.`, shapes: [] });
    }
    if (move.promotion) {
        motifs.push({ kind: 'promotes', priority: 88, phrase: `Le pion ${tone('idea', 'devient une dame')} !`, shapes: [mark(to, 'idea')] });
    }
    if (move.captured) {
        const taken: Piece = { role: move.captured as Role, side: enemy };
        const where = move.flags.includes('e') ? `${to[0]}${move.from[1]}` : to;
        motifs.push({ kind: 'capture', priority: 40 + VALUE[taken.role], phrase: `${capital(me.replace(/ [a-h][1-8]$/, ''))} ${tone('threat', 'prend')} ${nameOf(taken, where, viewer)}.`, shapes: dashed ? [mark(where, 'threat')] : [] });
    }
    // A minor piece leaving its first rank, when nothing else is said.
    const home = side === 'w' ? 0 : 7;
    if (opening && ['n', 'b'].includes(piece.role) && rankOf(move.from) === home && motifs.length === 0) {
        motifs.push({ kind: 'develops', priority: 10, phrase: `${capital(me)} ${tone('idea', 'entre en jeu')}.`, shapes: [] });
    }

    motifs.sort((a, b) => b.priority - a.priority);
    // Mate says it all.
    if (motifs[0]?.kind === 'mate') motifs.splice(1);
    return { motifs, shapes: collect(motifs), phrases: motifs.slice(0, 2).map((m) => m.phrase) };
}

/** The shapes of the strongest ideas, three arrows at most, without the same arrow twice. */
function collect(motifs: Motif[]): InsightShape[] {
    const shapes: InsightShape[] = [];
    let arrows = 0;
    const seen = new Set<string>();
    for (const motif of motifs) {
        const own = motif.shapes.filter((s) => s.kind === 'arrow').length;
        if (own && arrows + own > MAX_ARROWS) continue;
        for (const shape of motif.shapes) {
            const key = shape.kind === 'arrow' ? `${shape.from}${shape.to}` : `sq${shape.square}`;
            if (seen.has(key)) continue;
            seen.add(key);
            shapes.push(shape);
            if (shape.kind === 'arrow') arrows++;
        }
    }
    return shapes;
}

/**
 * Why a move was a mistake: the answer that punishes it (orange, dashed), what that answer attacks
 * (red squares), and the move that should have been played (green).
 * @param fen the position before the mistake
 * @param played the mistake
 * @param best the move that should have been played, if known
 * @param reply the best answer to the mistake, if known
 */
export function explainMistake(fen: string, played: Uci, best: Uci | null, reply: Uci | null, options: { viewer?: Color | null } = {}): Insight {
    const viewer = options.viewer ?? null;
    const shapes: InsightShape[] = [];
    const phrases: string[] = [];
    const motifs: Motif[] = [];
    if (reply) {
        const chess = new Chess(fen);
        try {
            const mistake = chess.move({ from: played.slice(0, 2), to: played.slice(2, 4), promotion: played[4] });
            const answer = explainMove(mistake.after, reply, { viewer, hypothetical: true });
            const replySan = new Chess(mistake.after).move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] }).san;
            shapes.push({ kind: 'arrow', from: reply.slice(0, 2), to: reply.slice(2, 4), tone: 'reply', dashed: true });
            // What the answer attacks, as red squares (its own arrows would crowd the board).
            for (const shape of answer.shapes) {
                if (shape.kind === 'square' && shape.tone === 'threat') shapes.push(shape);
                else if (shape.kind === 'arrow' && shape.tone === 'threat') shapes.push({ kind: 'square', square: shape.to, tone: 'threat' });
            }
            motifs.push(...answer.motifs);
            const idea = answer.motifs.find((m) => m.kind !== 'center' && m.kind !== 'develops' && m.kind !== 'opens');
            const sentence = idea ? lowerFirst(idea.phrase) : '';
            phrases.push(`Après ${tone('reply', `<strong>${frenchMove(replySan)}</strong>`)}${sentence ? `, ${sentence}` : '.'}`);
        } catch {
            // An answer that does not fit the position: nothing to show.
        }
    }
    if (best && best !== played) {
        shapes.push({ kind: 'arrow', from: best.slice(0, 2), to: best.slice(2, 4), tone: 'best' });
    }
    return { motifs, shapes: dedupe(shapes), phrases };
}

function dedupe(shapes: InsightShape[]): InsightShape[] {
    const seen = new Set<string>();
    return shapes.filter((shape) => {
        const key = shape.kind === 'arrow' ? `${shape.from}${shape.to}` : `sq${shape.square}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

function lowerFirst(phrase: string): string {
    // « Ton fou… » → « ton fou… », but a tag first (« <b…>Fourchette</b> ») keeps its word in the tag.
    return phrase.replace(/^(<b[^>]*>)?([A-ZÉ])/, (_, tag: string | undefined, letter: string) => `${tag ?? ''}${letter.toLowerCase()}`);
}

const FRENCH: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
/** A move written with French letters (Fxe5, Cf3), as on the score sheet. */
export function frenchMove(san: string): string {
    return san.replace(/[KQRBN]/g, (letter) => FRENCH[letter] ?? letter);
}

/** Whether a move is the capture back of a piece just taken on that square (often the only move, never a feat). */
export function isRecapture(previous: { to: string; captured?: string | undefined } | null, move: { to: string; captured?: string | undefined }): boolean {
    return previous !== null && previous.captured !== undefined && move.captured !== undefined && previous.to === move.to;
}

export { isHanging };
