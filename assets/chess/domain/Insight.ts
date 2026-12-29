import { Chess } from 'chess.js';
import type { InsightShape, InsightTone } from './coach/Shapes.ts';
import { Sketch } from './coach/Sketch.ts';
import { type Scene, stage, tinted } from './coach/Staging.ts';
import { type CoachName, frenchMove, speaker } from './coach/Voice.ts';
import type { Color, Square, Uci } from './types.ts';

/**
 * What a move does on the board, told the way a coach shows it with his fingers: the squares it aims at,
 * the pieces it attacks or protects, the line it opens, the fork, the skewer, the pin, the check. Read
 * from the position alone (no engine): the engine says how good a move is, this says why.
 *
 * Serves the moves that have no evidence of the engine (older reviews, variations played by hand); the
 * others are read by the coach (domain/coach). Both speak and draw the same way: scenes (coach/Staging.ts),
 * in the colours of coach/Shapes.ts.
 */
export type MotifKind = 'mate' | 'check' | 'fork' | 'skewer' | 'pin' | 'discovered' | 'threat' | 'capture' | 'defends' | 'opens' | 'center' | 'castle' | 'develops' | 'promotes';

export interface Motif {
    kind: MotifKind;
    priority: number;
    phrase: string;
    shapes: InsightShape[];
}

/** What does no harm by itself: none of it tells why the move before was a mistake. */
const HARMLESS: readonly MotifKind[] = ['center', 'develops', 'opens', 'castle', 'defends'];
export const hurts = ({ kind }: Motif): boolean => !HARMLESS.includes(kind);

export interface Insight {
    motifs: Motif[];
    scenes: Scene[];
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
const RAYS: ReadonlySet<Role> = new Set<Role>(['b', 'r', 'q']);
const CENTER: readonly Square[] = ['d4', 'e4', 'd5', 'e5'];
const ROOK_DIRS: ReadonlyArray<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP_DIRS: ReadonlyArray<[number, number]> = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const KNIGHT_JUMPS: ReadonlyArray<[number, number]> = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_STEPS: ReadonlyArray<[number, number]> = [...ROOK_DIRS, ...BISHOP_DIRS];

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
const list = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`);

// —— Reading a move ——

export interface ExplainOptions {
    /** The player who reads (« ton fou », « son cavalier »), or null for « le fou ». */
    viewer?: Color | null;
    /** Who speaks: Véra never raises her voice. */
    coach?: CoachName | undefined;
    /** The move before it, if known: a capture on the square where that one has just taken is a recapture. */
    last?: { to: string; captured?: string | undefined } | null;
}

/**
 * The ideas of a move, the strongest first.
 * @param fen the position before the move
 */
export function explainMove(fen: string, uci: Uci, options: ExplainOptions = {}): Insight {
    const viewer = options.viewer ?? null;
    const bang = speaker(options)(' !', '.');
    const before = new Chess(fen);
    let move;
    try {
        move = before.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
        return { motifs: [], scenes: [], phrases: [] };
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
    // What a move does is an idea, or a danger when it is the opponent's (coach/Shapes.ts).
    const colour: InsightTone = viewer !== null && (side === 'w') !== (viewer === 'white') ? 'threat' : 'idea';
    const key = (text: string) => `<b class="tone-${colour}">${text}</b>`;
    const line = (from: Square, dest: Square): InsightShape => ({ kind: 'line', from, to: dest, tone: colour });
    const ring = (square: Square): InsightShape => ({ kind: 'ring', square, tone: colour });
    const attackedBefore = new Set(b0.get(move.from) ? attacks(b0, move.from) : []);
    const attackedNow = attacks(b1, to);
    const kingSquare = [...b1].find(([, p]) => p.side === enemy && p.role === 'k')?.[0] ?? null;

    // Mate and check.
    if (after.isCheckmate()) {
        motifs.push({ kind: 'mate', priority: 100, phrase: `${key('Échec et mat')}${bang}`, shapes: kingSquare ? [...attackersOf(b1, kingSquare, side).slice(0, 2).map((s) => line(s, kingSquare)), ring(kingSquare)] : [] });
    } else if (after.inCheck() && kingSquare) {
        const checkers = attackersOf(b1, kingSquare, side);
        const discovered = !checkers.includes(to);
        motifs.push({
            kind: 'check',
            priority: 90,
            phrase: discovered ? `${key('Échec à la découverte')}${bang}` : checkers.length > 1 ? `${key('Échec double')}${bang}` : `${capital(me)} donne ${key('échec')}.`,
            shapes: [...checkers.map((s) => line(s, kingSquare)), ring(kingSquare)],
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
                        phrase: `${key('Enfilade')} : ${me} traverse ${nameOf(front, first, viewer)} jusqu’à ${nameOf(p, s, viewer)}.`,
                        shapes: [line(to, s), ring(first), ring(s)],
                    });
                } else if (VALUE[p.role] > VALUE[front.role] && (p.role === 'k' || p.role === 'q' || (p.role === 'r' && VALUE[front.role] < 5)) && front.role !== 'p') {
                    lined.add(first);
                    motifs.push({
                        kind: 'pin',
                        priority: 70,
                        phrase: `${capital(me)} ${key('cloue')} ${nameOf(front, first, viewer)} sur ${nameOf(p, s, viewer)}.`,
                        shapes: [line(to, s), ring(first)],
                    });
                }
                break;
            }
        }
    }

    const threats = targets.filter((s) => !lined.has(s)).sort((a, b) => VALUE[b1.get(b)!.role] - VALUE[b1.get(a)!.role]);
    if (threats.length + (inCheck ? 1 : 0) >= 2 && threats.length >= 1 && VALUE[b1.get(threats[0]!)!.role] >= 3) {
        const forked = (inCheck ? [nameOf(b1.get(kingSquare!)!, kingSquare!, viewer)] : []).concat(threats.slice(0, inCheck ? 1 : 2).map((s) => nameOf(b1.get(s)!, s, viewer)));
        motifs.push({
            kind: 'fork',
            priority: 85,
            phrase: `${key('Fourchette')} : ${me} attaque ${list(forked)}.`,
            shapes: (inCheck ? [kingSquare!, threats[0]!] : threats.slice(0, 2)).flatMap((s) => [line(to, s), ring(s)]),
        });
    } else if (threats.length >= 1) {
        const s = threats[0]!;
        const target = b1.get(s)!;
        const free = attackersOf(b1, s, enemy).length === 0;
        motifs.push({
            kind: 'threat',
            priority: 50 + VALUE[target.role] * 2,
            phrase: `${capital(me)} ${key('attaque')} ${nameOf(target, s, viewer)}${free ? ', qui n’est pas défendu' + (FEMININE.has(target.role) ? 'e' : '') : ''}.`,
            shapes: [line(to, s), ring(s)],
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
                phrase: `En quittant ${move.from}, ${me.replace(/ [a-h][1-8]$/, '')} découvre ${nameOf(slider, square, viewer)}, qui ${key('attaque')} ${nameOf(b1.get(s)!, s, viewer)}.`,
                shapes: [line(square, s), ring(s)],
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
        const way = diagonal ? 'la diagonale' : fileOf(opened.far) === fileOf(opened.slider) ? 'la colonne' : 'la rangée';
        motifs.push({
            kind: 'opens',
            priority: 30,
            phrase: `${capital(me)} ${key(`ouvre ${way}`)} ${ofName(nameOf(slider, opened.slider, viewer))}.`,
            shapes: [line(opened.slider, opened.far)],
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
            phrase: `${capital(me)} ${key('protège')} ${nameOf(b1.get(s)!, s, viewer)}.`,
            shapes: [line(to, s), ring(s)],
        });
    }

    // The centre, in the opening: the squares aimed at, the pawn that takes its place there.
    const opening = Number(fen.split(' ')[5] ?? 1) <= 12;
    if (opening && !castles && ['p', 'n', 'b'].includes(piece.role)) {
        const aimed = attackedNow.filter((s) => CENTER.includes(s) && b1.get(s)?.side !== side && !attackedBefore.has(s));
        const occupies = piece.role === 'p' && CENTER.includes(to);
        if (aimed.length || occupies) {
            const what = occupies ? `${key('occupe le centre')}${aimed.length ? ` et vise ${list(aimed)}` : ''}` : aimed.length > 1 ? `${key('vise le centre')} (${list(aimed)})` : `${key('vise la case')} ${aimed[0]}`;
            motifs.push({
                kind: 'center',
                priority: 25,
                phrase: `${capital(me)} ${what}.`,
                shapes: aimed.slice(0, 2).flatMap((s) => (RAYS.has(piece.role) ? [line(to, s), ring(s)] : [ring(s)])),
            });
        }
    }

    if (castles) {
        motifs.push({ kind: 'castle', priority: 20, phrase: `Le roi ${key('se met à l’abri')} et la tour entre en jeu.`, shapes: [] });
    }
    if (move.promotion) {
        motifs.push({ kind: 'promotes', priority: 88, phrase: `Le pion ${key('devient une dame')}${bang}`, shapes: [] });
    }
    if (move.captured) {
        const taken: Piece = { role: move.captured as Role, side: enemy };
        const where = move.flags.includes('e') ? `${to[0]}${move.from[1]}` : to;
        // A piece taken counts more than one attacked.
        motifs.push({ kind: 'capture', priority: (taken.role === 'p' ? 40 : 60) + VALUE[taken.role], phrase: `${capital(me.replace(/ [a-h][1-8]$/, ''))} ${isRecapture(options.last ?? null, move) ? key('reprend') : `${key('prend')} ${nameOf(taken, where, viewer)}`}.`, shapes: [] });
    }
    // A minor piece leaving its first rank, when nothing else is said.
    const home = side === 'w' ? 0 : 7;
    if (opening && ['n', 'b'].includes(piece.role) && rankOf(move.from) === home && motifs.length === 0) {
        motifs.push({ kind: 'develops', priority: 10, phrase: `${capital(me)} ${key('entre en jeu')}.`, shapes: [] });
    }

    motifs.sort((a, b) => b.priority - a.priority);
    // Mate says it all.
    if (motifs[0]?.kind === 'mate') motifs.splice(1);
    const told = motifs.slice(0, 2);
    return { motifs, scenes: stage(told.map((motif) => ({ phrases: [motif.phrase], shapes: motif.shapes }))), phrases: told.map((motif) => motif.phrase) };
}

/**
 * Why a move was a mistake: the answer that punishes it, and what that answer attacks. What should have been played is
 * a scene of its own (coach/PlainCoach.ts).
 * @param fen the position before the mistake
 * @param played the mistake
 * @param reply the best answer to the mistake, if known
 */
export function explainMistake(fen: string, played: Uci, reply: Uci | null, options: ExplainOptions = {}): Insight {
    const chess = new Chess(fen);
    const move = (uci: Uci) => {
        try {
            return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        } catch {
            return null;
        }
    };
    const before = move(played);
    const after = before?.after;
    const answer = after && reply ? move(reply) : null;
    // An answer that does not fit the position: nothing to show.
    if (!after || !answer || !reply) return { motifs: [], scenes: [], phrases: [] };
    const viewer = options.viewer ?? null;
    const { motifs } = explainMove(after, reply, { ...options, last: before });
    const idea = motifs.find(hurts);
    if (!idea) return { motifs, scenes: [], phrases: [] };
    const mine = viewer !== null && (answer.color === 'w') === (viewer === 'white');
    const sketch = new Sketch(after);
    sketch.arrow(reply, mine ? 'best' : 'threat');
    if (answer.captured) sketch.ring(answer.to, mine ? 'idea' : 'threat');
    for (const shape of idea.shapes) {
        if (shape.kind === 'line') sketch.line(shape.from, shape.to, shape.tone);
        else if (shape.kind === 'ring') sketch.ring(shape.square, shape.tone);
    }
    const phrase = `Après <strong>${frenchMove(answer.san)}</strong>, ${lowerFirst(idea.phrase)}`;
    const scene = tinted({ phrases: [phrase], shapes: sketch.done() });
    return { motifs, scenes: [scene], phrases: scene.phrases };
}

export function lowerFirst(phrase: string): string {
    // « Ton fou… » → « ton fou… », but a tag first (« <b…>Fourchette</b> ») keeps its word in the tag.
    return phrase.replace(/^(<b[^>]*>)?([A-ZÉ])/, (_, tag: string | undefined, letter: string) => `${tag ?? ''}${letter.toLowerCase()}`);
}

/** Whether a move is the capture back of a piece just taken on that square (often the only move, never a feat). */
export function isRecapture(previous: { to: string; captured?: string | undefined } | null, move: { to: string; captured?: string | undefined }): boolean {
    return previous !== null && previous.captured !== undefined && move.captured !== undefined && previous.to === move.to;
}
