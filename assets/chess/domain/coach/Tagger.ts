/*
 * The tactical themes of a line, ported from Lichess's puzzle tagger: tagger/cook.py and tagger/util.py
 * of https://github.com/ornicar/lichess-puzzler (© Lichess, AGPL-3.0-or-later, like this file).
 *
 * Each function keeps the name, the order of the tests and the quirks of the original, so that a fix
 * there can be carried here line by line; its test cases are in tests/js/tagger.test.ts. The tags that
 * judge the evaluation (crushing, advantage, equality) and the length of the line are left out: the
 * engine says how good, this says what happens.
 */
import { Chess } from 'chess.js';
import { between, collinear, distance, fileOf, KING_VALUE, other, Position, RAY_ROLES, rankOf, type Role, type Side, squareAt, VALUE } from '../board/Position.ts';
import type { Square } from '../types.ts';
import { isCapture, isCastling, isLegal, type LineNode, type TacticalLine } from './Line.ts';

export type Theme =
    | 'mate' | 'mateIn1' | 'mateIn2' | 'mateIn3' | 'mateIn4' | 'mateIn5'
    | 'smotheredMate' | 'backRankMate' | 'anastasiaMate' | 'hookMate' | 'arabianMate' | 'bodenMate' | 'doubleBishopMate' | 'dovetailMate'
    | 'attraction' | 'deflection' | 'overloading' | 'advancedPawn' | 'doubleCheck' | 'quietMove' | 'defensiveMove' | 'sacrifice'
    | 'xRayAttack' | 'fork' | 'hangingPiece' | 'trappedPiece' | 'discoveredAttack' | 'exposedKing' | 'skewer' | 'collinearMove'
    | 'interference' | 'intermezzo' | 'pin' | 'attackingF2F7' | 'clearance' | 'enPassant' | 'castling' | 'promotion' | 'underPromotion'
    | 'capturingDefender' | 'pawnEndgame' | 'queenEndgame' | 'rookEndgame' | 'bishopEndgame' | 'knightEndgame' | 'queenRookEndgame'
    | 'kingsideAttack' | 'queensideAttack';

/** python-chess's piece type numbers, which one test of cook.py compares to a value (kept as is). */
const PIECE_TYPE: Record<Role, number> = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
const index = (square: Square) => rankOf(square) * 8 + fileOf(square);
/** SquareSet.pop() of python-chess: the lowest square. */
const lowest = (squares: Square[]): Square | null => (squares.length ? squares.reduce((a, b) => (index(b) < index(a) ? b : a)) : null);

// —— util.py ——

function isAdvancedPawnMove(node: LineNode): boolean {
    if (node.move.promotion) return true;
    if (node.moved !== 'p') return false;
    const to = rankOf(node.move.to);
    return node.mover === 'b' ? to < 3 : to > 4;
}

function isVeryAdvancedPawnMove(node: LineNode): boolean {
    if (!isAdvancedPawnMove(node)) return false;
    const to = rankOf(node.move.to);
    return node.mover === 'b' ? to < 2 : to > 5;
}

const isKingMove = (node: LineNode) => node.moved === 'k';
const kingCastles = (node: LineNode) => isKingMove(node) && distance(node.move.from, node.move.to) > 1;

/** util.is_trapped: a piece of the side to move that cannot get away. */
export function isTrapped(fen: string, square: Square): boolean {
    const board = Position.fromFen(fen);
    if (board.isCheck() || board.isPinned(square)) return false;
    const piece = board.at(square);
    if (!piece || piece.role === 'p' || piece.role === 'k') return false;
    if (!board.isInBadSpot(square)) return false;
    for (const escape of new Chess(fen, { skipValidation: true }).moves({ verbose: true })) {
        if (escape.from !== square) continue;
        const capturing = board.at(escape.to);
        if (capturing && VALUE[capturing.role] >= VALUE[piece.role]) return false;
        if (!Position.fromFen(escape.after).isInBadSpot(escape.to)) return false;
    }
    return true;
}

// —— cook.py ——

/** The name of a mate, when its last position has one. */
export function mateTheme(line: TacticalLine): Theme | null {
    if (smotheredMate(line)) return 'smotheredMate';
    if (backRankMate(line)) return 'backRankMate';
    if (anastasiaMate(line)) return 'anastasiaMate';
    if (hookMate(line)) return 'hookMate';
    if (arabianMate(line)) return 'arabianMate';
    return bodenOrDoubleBishopMate(line) ?? (dovetailMate(line) ? 'dovetailMate' : null);
}

export function cook(line: TacticalLine): Theme[] {
    const tags: Theme[] = [];
    const mateTag = mateIn(line);
    if (mateTag) {
        tags.push(mateTag, 'mate');
        const named = mateTheme(line);
        if (named) tags.push(named);
    }
    if (attraction(line)) tags.push('attraction');
    if (deflection(line)) tags.push('deflection');
    else if (overloading(line)) tags.push('overloading');
    if (advancedPawn(line)) tags.push('advancedPawn');
    if (doubleCheck(line)) tags.push('doubleCheck');
    if (quietMove(line)) tags.push('quietMove');
    if (defensiveMove(line) || checkEscape(line)) tags.push('defensiveMove');
    if (sacrifice(line)) tags.push('sacrifice');
    if (xRay(line)) tags.push('xRayAttack');
    if (fork(line)) tags.push('fork');
    if (hangingPiece(line)) tags.push('hangingPiece');
    if (trappedPiece(line)) tags.push('trappedPiece');
    if (discoveredAttack(line)) tags.push('discoveredAttack');
    if (exposedKing(line)) tags.push('exposedKing');
    if (skewer(line)) tags.push('skewer');
    if (collinearMove(line)) tags.push('collinearMove');
    if (selfInterference(line) || interference(line)) tags.push('interference');
    if (intermezzo(line)) tags.push('intermezzo');
    if (pinPreventsAttack(line) || pinPreventsEscape(line)) tags.push('pin');
    if (attackingF2F7(line)) tags.push('attackingF2F7');
    if (clearance(line)) tags.push('clearance');
    if (enPassant(line)) tags.push('enPassant');
    if (castling(line)) tags.push('castling');
    if (promotion(line)) tags.push('promotion');
    if (underPromotion(line)) tags.push('underPromotion');
    if (capturingDefender(line)) tags.push('capturingDefender');
    if (pieceEndgame(line, 'p')) tags.push('pawnEndgame');
    else if (pieceEndgame(line, 'q')) tags.push('queenEndgame');
    else if (pieceEndgame(line, 'r')) tags.push('rookEndgame');
    else if (pieceEndgame(line, 'b')) tags.push('bishopEndgame');
    else if (pieceEndgame(line, 'n')) tags.push('knightEndgame');
    else if (queenRookEndgame(line)) tags.push('queenRookEndgame');
    if (!tags.includes('backRankMate') && !tags.includes('fork')) {
        if (kingsideAttack(line)) tags.push('kingsideAttack');
        else if (queensideAttack(line)) tags.push('queensideAttack');
    }
    return tags;
}

const povMoves = (line: TacticalLine) => line.povIndexes();

export function advancedPawn(line: TacticalLine): boolean {
    return povMoves(line).some((i) => isVeryAdvancedPawnMove(line.nodes[i]!));
}

export function doubleCheck(line: TacticalLine): boolean {
    return povMoves(line).some((i) => line.nodes[i]!.after.checkers().length > 1);
}

export function sacrifice(line: TacticalLine): boolean {
    const diffs = line.nodes.map((_, i) => line.materialAfter(i));
    const initial = diffs[0]!;
    for (const i of povMoves(line).slice(1)) {
        if (diffs[i]! - initial <= -2) {
            return !line.nodes.some((n, j) => j >= 2 && j % 2 === 0 && n.move.promotion);
        }
    }
    return false;
}

export function xRay(line: TacticalLine): boolean {
    for (const i of povMoves(line).slice(1)) {
        const node = line.nodes[i]!;
        if (!isCapture(node)) continue;
        const prevOp = line.nodes[i - 1]!;
        if (prevOp.move.to !== node.move.to || prevOp.moved === 'k') continue;
        const prevPl = line.nodes[i - 2]!;
        if (prevPl.move.to !== prevOp.move.to) continue;
        if (between(node.move.from, node.move.to).includes(prevOp.move.from)) return true;
    }
    return false;
}

export function fork(line: TacticalLine): boolean {
    return povMoves(line).slice(0, -1).some((i) => forked(line.nodes[i]!).length > 1);
}

/** The pieces a move attacks at once, that count for a fork: worth more than it, or loose and unable to take it. */
export function forked(node: LineNode): Square[] {
    const board = node.after;
    if (board.isInBadSpot(node.move.to)) return [];
    return board.attackedEnemies(node.move.to).flatMap(([square, piece]) => {
        if (piece.role === 'p') return [];
        return KING_VALUE[piece.role] > KING_VALUE[node.moved] || (board.isHanging(square) && !board.attackers(other(node.mover), node.move.to).includes(square)) ? [square] : [];
    });
}

export function hangingPiece(line: TacticalLine): boolean {
    const n0 = line.nodes[0]!;
    const n1 = line.nodes[1]!;
    const to = n1.move.to;
    const captured = n0.after.at(to);
    if (n0.after.isCheck() && (!captured || captured.role === 'p')) return false;
    if (captured && captured.role !== 'p' && n0.after.isHanging(to)) {
        const opCapture = n0.before.at(n0.move.to);
        if (opCapture && VALUE[opCapture.role] >= VALUE[captured.role] && n0.move.to === to) return false;
        if (line.nodes.length < 4) return true;
        if (line.materialAfter(3) >= line.materialAfter(1)) return true;
    }
    return false;
}

export function trappedPiece(line: TacticalLine): boolean {
    for (const i of povMoves(line).slice(1)) {
        const node = line.nodes[i]!;
        let square = node.move.to;
        const captured = node.before.at(square);
        if (captured && captured.role !== 'p') {
            const prev = line.nodes[i - 1]!;
            if (prev.move.to === square) square = prev.move.from;
            if (isTrapped(prev.move.before, square)) return true;
        }
    }
    return false;
}

export function overloading(_line: TacticalLine): boolean {
    return false;
}

export function discoveredCheck(line: TacticalLine): boolean {
    return povMoves(line).some((i) => {
        const node = line.nodes[i]!;
        const checkers = node.after.checkers();
        return checkers.length > 0 && !checkers.includes(node.move.to);
    });
}

export function discoveredAttack(line: TacticalLine): boolean {
    if (discoveredCheck(line)) return true;
    for (const i of povMoves(line).slice(1)) {
        const node = line.nodes[i]!;
        if (!isCapture(node)) continue;
        const ray = between(node.move.from, node.move.to);
        if (line.nodes[i - 1]!.move.to === node.move.to) return false;
        const prev = line.nodes[i - 2]!;
        if (ray.includes(prev.move.from) && node.move.to !== prev.move.to && node.move.from !== prev.move.to && !isCastling(prev)) return true;
    }
    return false;
}

export function quietMove(line: TacticalLine): boolean {
    return line.nodes.some((node, i) =>
        node.mover === line.pov
        && i < line.nodes.length - 1
        && !node.after.isCheck()
        && !node.before.isCheck()
        && !isCapture(node)
        && node.after.attackedEnemies(node.move.to).length === 0
        && !isAdvancedPawnMove(node)
        && node.moved !== 'k');
}

export function defensiveMove(line: TacticalLine): boolean {
    if (line.last.legalBefore < 3) return false;
    const node = line.last;
    if (node.after.isCheck() || isCapture(node)) return false;
    if (node.after.attackedEnemies(node.move.to).length) return false;
    return !isAdvancedPawnMove(node);
}

export function checkEscape(line: TacticalLine): boolean {
    for (const i of povMoves(line)) {
        const node = line.nodes[i]!;
        if (node.after.isCheck() || isCapture(node)) return false;
        if (node.legalBefore < 3) return false;
        if (node.before.isCheck()) return true;
    }
    return false;
}

export function attraction(line: TacticalLine): boolean {
    for (let i = 1; i < line.nodes.length; i++) {
        const node = line.nodes[i]!;
        if (node.mover !== line.pov) continue;
        const firstMoveTo = node.move.to;
        const reply = line.nodes[i + 1];
        if (reply && reply.move.to === firstMoveTo) {
            const attracted = reply.moved;
            if (attracted === 'k' || attracted === 'q' || attracted === 'r') {
                const next = line.nodes[i + 2];
                if (next && next.after.attackers(line.pov, firstMoveTo).includes(next.move.to)) {
                    if (attracted === 'k') return true;
                    const n3 = line.nodes[i + 4];
                    if (n3 && n3.move.to === firstMoveTo) return true;
                }
            }
        }
    }
    return false;
}

export const deflection = (line: TacticalLine): boolean => deflected(line) !== null;

/** Where the line takes what a piece drawn away no longer guards. */
export function deflected(line: TacticalLine): number | null {
    for (const i of povMoves(line).slice(1)) {
        const node = line.nodes[i]!;
        const captured = node.before.at(node.move.to);
        if (!captured && !node.move.promotion) continue;
        if (captured && KING_VALUE[captured.role] > KING_VALUE[node.moved]) continue;
        const square = node.move.to;
        const prevOp = line.nodes[i - 1]!.move;
        const grandpa = line.nodes[i - 2]!;
        const prevPlayer = grandpa.move;
        const prevPlayerCapture = grandpa.before.at(prevPlayer.to);
        const attacksFrom = grandpa.after.attacks(prevOp.from);
        if (
            // cook.py compares a value to a piece type here: kept as it is.
            (!prevPlayerCapture || VALUE[prevPlayerCapture.role] < PIECE_TYPE[grandpa.moved])
            && square !== prevOp.to
            && square !== prevPlayer.to
            && (prevOp.to === prevPlayer.to || grandpa.after.isCheck())
            && (attacksFrom.includes(square) || (!!node.move.promotion && fileOf(node.move.to) === fileOf(prevOp.from) && attacksFrom.includes(node.move.from)))
            && !node.before.attacks(prevOp.to).includes(square)
        ) return i;
    }
    return null;
}

export function exposedKing(line: TacticalLine): boolean {
    const board = line.nodes[0]!.after;
    const king = board.king(other(line.pov));
    if (!king) return false;
    // Read from pov's side of the board: the enemy king on its own three ranks…
    const toward = line.pov === 'w' ? -1 : 1;
    const rank = line.pov === 'w' ? rankOf(king) : 7 - rankOf(king);
    if (rank < 5) return false;
    // …with no pawn of its own in front of it or beside it.
    const f = fileOf(king);
    const r = rankOf(king);
    const around = [squareAt(f, r + toward), ...(f > 0 ? [squareAt(f - 1, r), squareAt(f - 1, r + toward)] : []), ...(f < 7 ? [squareAt(f + 1, r), squareAt(f + 1, r + toward)] : [])];
    for (const square of around) {
        const piece = square ? board.at(square) : undefined;
        if (piece?.role === 'p' && piece.side !== line.pov) return false;
    }
    return povMoves(line).slice(1, -1).some((i) => line.nodes[i]!.after.isCheck());
}

export const skewer = (line: TacticalLine): boolean => skewered(line) !== null;

/** Where the line takes the piece behind the one that had to go. */
export function skewered(line: TacticalLine): number | null {
    for (const i of povMoves(line).slice(1)) {
        const node = line.nodes[i]!;
        const prev = line.nodes[i - 1]!;
        const capture = node.before.at(node.move.to);
        if (capture && RAY_ROLES.has(node.moved) && !node.mate) {
            const ray = between(node.move.from, node.move.to);
            if (prev.move.to === node.move.to || !ray.includes(prev.move.from)) continue;
            if (KING_VALUE[prev.moved] > KING_VALUE[capture.role] && node.before.isInBadSpot(node.move.to)) return i;
        }
    }
    return null;
}

export function selfInterference(line: TacticalLine): boolean {
    for (const i of povMoves(line).slice(1)) {
        const node = line.nodes[i]!;
        const square = node.move.to;
        const capture = node.before.at(square);
        if (capture && node.before.isHanging(square)) {
            const initBoard = line.nodes[i - 2]!.after;
            const defender = lowest(initBoard.attackers(capture.side, square));
            const defenderPiece = defender ? initBoard.at(defender) : undefined;
            if (defender && defenderPiece && RAY_ROLES.has(defenderPiece.role) && between(square, defender).includes(line.nodes[i - 1]!.move.to)) return true;
        }
    }
    return false;
}

export function interference(line: TacticalLine): boolean {
    for (const i of povMoves(line).slice(1)) {
        const node = line.nodes[i]!;
        const square = node.move.to;
        const capture = node.before.at(square);
        if (capture && square !== line.nodes[i - 1]!.move.to && node.before.isHanging(square)) {
            const initBoard = line.nodes[i - 3]!.after;
            const defender = lowest(initBoard.attackers(capture.side, square));
            const defenderPiece = defender ? initBoard.at(defender) : undefined;
            if (defender && defenderPiece && RAY_ROLES.has(defenderPiece.role) && between(square, defender).includes(line.nodes[i - 2]!.move.to)) return true;
        }
    }
    return false;
}

export function intermezzo(line: TacticalLine): boolean {
    for (const i of povMoves(line).slice(1)) {
        const node = line.nodes[i]!;
        if (!isCapture(node)) continue;
        const captureSquare = node.move.to;
        const opNode = line.nodes[i - 1]!;
        const prevPov = line.nodes[i - 2]!;
        if (!prevPov.after.attackers(other(line.pov), captureSquare).includes(opNode.move.from)) {
            if (prevPov.move.to !== captureSquare) {
                const prevOp = line.nodes[i - 3]!;
                return prevOp.move.to === captureSquare && isCapture(prevOp) && isLegal(prevOp.move.after, node.move.from, node.move.to);
            }
        }
    }
    return false;
}

/** The pinned piece cannot attack a piece of pov's. */
export function pinPreventsAttack(line: TacticalLine): boolean {
    return povMoves(line).some((i) => keptFromAttacking(line.nodes[i]!.after, line.pov).length > 0);
}

function keptFromAttacking(board: Position, pov: Side): Square[] {
    return board.all(other(pov)).flatMap(([square, piece]) => {
        const pinDir = board.pin(square);
        return pinDir && board.attacks(square).some((attack) => {
            const attacked = board.at(attack);
            return attacked?.side === pov && !pinDir.includes(attack) && (VALUE[attacked.role] > VALUE[piece.role] || board.isHanging(attack));
        }) ? [square] : [];
    });
}

/** The pinned piece cannot escape the attack. */
export function pinPreventsEscape(line: TacticalLine): boolean {
    return povMoves(line).some((i) => keptFromEscaping(line.nodes[i]!.after, line.pov).length > 0);
}

function keptFromEscaping(board: Position, pov: Side): Square[] {
    return board.all(other(pov)).flatMap(([pinnedSquare, pinned]) => {
        const pinDir = board.pin(pinnedSquare);
        return pinDir && board.attackers(pov, pinnedSquare).some((attackerSquare) => {
            if (!pinDir.includes(attackerSquare)) return false;
            const attacker = board.at(attackerSquare)!;
            return VALUE[pinned.role] > VALUE[attacker.role] || (
                board.isHanging(pinnedSquare)
                && !board.attackers(other(pov), attackerSquare).includes(pinnedSquare)
                && board.pseudoTargets(pinnedSquare).some((to) => !pinDir.includes(to))
            );
        }) ? [pinnedSquare] : [];
    });
}

/** The pieces a pin holds, that count for the theme: they would attack, or run away. */
export const held = (board: Position, pov: Side): Square[] => [...new Set([...keptFromAttacking(board, pov), ...keptFromEscaping(board, pov)])];

export function attackingF2F7(line: TacticalLine): boolean {
    for (const i of povMoves(line)) {
        const node = line.nodes[i]!;
        const square = node.move.to;
        if (node.before.at(square) && (square === 'f2' || square === 'f7')) {
            const king = node.after.at(square === 'f7' ? 'e8' : 'e1');
            return king !== undefined && king.role === 'k' && king.side !== line.pov;
        }
    }
    return false;
}

function sideAttack(line: TacticalLine, cornerFile: number, kingFiles: number[], nbPieces: number): boolean {
    const backRank = line.pov === 'w' ? 7 : 0;
    const init = line.nodes[0]!.after;
    const king = init.king(other(line.pov));
    if (!king || rankOf(king) !== backRank || !kingFiles.includes(fileOf(king)) || init.count() < nbPieces || !povMoves(line).some((i) => line.nodes[i]!.after.isCheck())) return false;
    let score = 0;
    const corner = squareAt(cornerFile, backRank)!;
    for (const i of povMoves(line)) {
        const node = line.nodes[i]!;
        const cornerDist = distance(corner, node.move.to);
        if (node.after.isCheck()) score++;
        if (isCapture(node) && cornerDist <= 3) score++;
        else if (cornerDist >= 5) score--;
    }
    return score >= 2;
}

export const kingsideAttack = (line: TacticalLine) => sideAttack(line, 7, [6, 7], 20);
export const queensideAttack = (line: TacticalLine) => sideAttack(line, 0, [0, 1, 2], 18);

export function clearance(line: TacticalLine): boolean {
    for (const i of povMoves(line).slice(1)) {
        const node = line.nodes[i]!;
        const board = node.after;
        if (node.before.at(node.move.to)) continue;
        const piece = board.at(node.move.to);
        if (!piece || !RAY_ROLES.has(piece.role)) continue;
        const prev = line.nodes[i - 2]!;
        const prevMove = prev.move;
        if (
            !prevMove.promotion
            && prevMove.to !== node.move.from
            && prevMove.to !== node.move.to
            && !node.before.isCheck()
            && (!board.isCheck() || line.nodes[i - 1]!.moved !== 'k')
            && (prevMove.from === node.move.to || between(node.move.from, node.move.to).includes(prevMove.from))
            && (!prev.before.at(prevMove.to) || prev.after.isInBadSpot(prevMove.to))
        ) return true;
    }
    return false;
}

export function enPassant(line: TacticalLine): boolean {
    return povMoves(line).some((i) => {
        const node = line.nodes[i]!;
        return node.moved === 'p' && fileOf(node.move.from) !== fileOf(node.move.to) && !node.before.at(node.move.to);
    });
}

export function collinearMove(line: TacticalLine): boolean {
    for (const i of povMoves(line)) {
        const node = line.nodes[i]!;
        if (!RAY_ROLES.has(node.moved) || isCapture(node)) continue;
        const prevBoard = node.before;
        const { from, to } = node.move;
        for (const square of prevBoard.attacks(from)) {
            const piece = prevBoard.at(square);
            if (!piece || piece.side === line.pov || !RAY_ROLES.has(piece.role)) continue;
            if (!collinear(from, square, to)) continue;
            const orthogonal = rankOf(from) === rankOf(square) || fileOf(from) === fileOf(square);
            if (orthogonal && piece.role === 'b') continue;
            if (!orthogonal && piece.role === 'r') continue;
            if (isLegal(node.move.before, from, square)) return true;
        }
    }
    return false;
}

export function castling(line: TacticalLine): boolean {
    return povMoves(line).some((i) => kingCastles(line.nodes[i]!));
}

export function promotion(line: TacticalLine): boolean {
    return povMoves(line).some((i) => !!line.nodes[i]!.move.promotion);
}

export function underPromotion(line: TacticalLine): boolean {
    for (const i of povMoves(line)) {
        const node = line.nodes[i]!;
        if (node.mate) return node.move.promotion === 'n';
        if (node.move.promotion && node.move.promotion !== 'q') return true;
    }
    return false;
}

export function capturingDefender(line: TacticalLine): boolean {
    for (const i of povMoves(line).slice(1)) {
        const node = line.nodes[i]!;
        const capture = node.before.at(node.move.to);
        if (
            node.mate
            || (capture && node.moved !== 'k' && VALUE[capture.role] <= VALUE[node.moved] && node.before.isHanging(node.move.to) && line.nodes[i - 1]!.move.to !== node.move.to)
        ) {
            const prev = line.nodes[i - 2]!;
            if (!prev.after.isCheck() && prev.move.to !== node.move.from) {
                const init = prev.before;
                const defenderSquare = prev.move.to;
                const defender = init.at(defenderSquare);
                if (defender && init.attackers(defender.side, node.move.to).includes(defenderSquare) && !init.isCheck()) return true;
            }
        }
    }
    return false;
}

export function backRankMate(line: TacticalLine): boolean {
    const node = line.last;
    const board = node.after;
    const king = board.king(other(line.pov));
    if (!king) return false;
    const backRank = line.pov === 'w' ? 7 : 0;
    if (!node.mate || rankOf(king) !== backRank) return false;
    const toward = line.pov === 'w' ? -1 : 1;
    const f = fileOf(king);
    const squares = [squareAt(f, rankOf(king) + toward), ...(f < 7 ? [squareAt(f + 1, rankOf(king) + toward)] : []), ...(f > 0 ? [squareAt(f - 1, rankOf(king) + toward)] : [])];
    for (const square of squares) {
        const piece = square ? board.at(square) : undefined;
        if (!piece || piece.side === line.pov || board.attackers(line.pov, square!).length) return false;
    }
    return board.checkers().some((c) => rankOf(c) === backRank);
}

export function anastasiaMate(line: TacticalLine): boolean {
    const node = line.last;
    const board = node.after;
    const king = board.king(other(line.pov));
    if (!king || ![0, 7].includes(fileOf(king)) || [0, 7].includes(rankOf(king))) return false;
    if (fileOf(node.move.to) !== fileOf(king) || !['q', 'r'].includes(node.moved)) return false;
    const inward = fileOf(king) === 0 ? 1 : -1;
    const blocker = board.at(squareAt(fileOf(king) + inward, rankOf(king))!);
    if (!blocker || blocker.side === line.pov) return false;
    const knight = board.at(squareAt(fileOf(king) + 3 * inward, rankOf(king))!);
    return knight !== undefined && knight.side === line.pov && knight.role === 'n';
}

export function hookMate(line: TacticalLine): boolean {
    const node = line.last;
    const board = node.after;
    const king = board.king(other(line.pov));
    if (!king || node.moved !== 'r' || distance(node.move.to, king) !== 1) return false;
    for (const rookDefender of board.attackers(line.pov, node.move.to)) {
        const defender = board.at(rookDefender);
        if (defender?.role === 'n' && distance(rookDefender, king) === 1) {
            for (const knightDefender of board.attackers(line.pov, rookDefender)) {
                if (board.at(knightDefender)?.role === 'p') return true;
            }
        }
    }
    return false;
}

export function arabianMate(line: TacticalLine): boolean {
    const node = line.last;
    const board = node.after;
    const king = board.king(other(line.pov));
    if (!king || ![0, 7].includes(fileOf(king)) || ![0, 7].includes(rankOf(king)) || node.moved !== 'r' || distance(node.move.to, king) !== 1) return false;
    return board.attackers(line.pov, node.move.to).some((s) => board.at(s)?.role === 'n' && Math.abs(rankOf(s) - rankOf(king)) === 2 && Math.abs(fileOf(s) - fileOf(king)) === 2);
}

export function bodenOrDoubleBishopMate(line: TacticalLine): Theme | null {
    const board = line.last.after;
    const king = board.king(other(line.pov));
    if (!king) return null;
    const bishops = board.all(line.pov).filter(([, p]) => p.role === 'b').map(([s]) => s).sort((a, b) => index(a) - index(b));
    if (bishops.length < 2) return null;
    for (const [square] of allSquaresNear(king)) {
        if (!board.attackers(line.pov, square).every((s) => board.at(s)?.role === 'b')) return null;
    }
    return (fileOf(bishops[0]!) < fileOf(king)) === (fileOf(bishops[1]!) > fileOf(king)) ? 'bodenMate' : 'doubleBishopMate';
}

/** The squares at a distance of less than 2 from a square, itself included. */
function allSquaresNear(square: Square): Array<[Square]> {
    const out: Array<[Square]> = [];
    for (let f = fileOf(square) - 1; f <= fileOf(square) + 1; f++) {
        for (let r = rankOf(square) - 1; r <= rankOf(square) + 1; r++) {
            const s = squareAt(f, r);
            if (s) out.push([s]);
        }
    }
    return out;
}

export function dovetailMate(line: TacticalLine): boolean {
    const node = line.last;
    const board = node.after;
    const king = board.king(other(line.pov));
    if (!king || [0, 7].includes(fileOf(king)) || [0, 7].includes(rankOf(king))) return false;
    const queen = node.move.to;
    if (node.moved !== 'q' || fileOf(queen) === fileOf(king) || rankOf(queen) === rankOf(king) || distance(queen, king) > 1) return false;
    for (const [square] of allSquaresNear(king)) {
        if (square === king || square === queen) continue;
        const attackers = board.attackers(line.pov, square);
        if (attackers.length === 1 && attackers[0] === queen) {
            if (board.at(square)) return false;
        } else if (attackers.length) return false;
    }
    return true;
}

export function pieceEndgame(line: TacticalLine, role: Role): boolean {
    for (const board of [line.nodes[0]!.after, line.nodes[1]!.after]) {
        const pieces = board.all();
        if (!pieces.some(([, p]) => p.role === role)) return false;
        if (pieces.some(([, p]) => p.role !== 'k' && p.role !== 'p' && p.role !== role)) return false;
    }
    return true;
}

export function queenRookEndgame(line: TacticalLine): boolean {
    const test = (board: Position) => {
        const pieces = board.all().map(([, p]) => p.role);
        return pieces.filter((r) => r === 'q').length === 1 && pieces.includes('r') && pieces.every((r) => ['q', 'r', 'p', 'k'].includes(r));
    };
    return test(line.nodes[0]!.after) && test(line.nodes[1]!.after);
}

export function smotheredMate(line: TacticalLine): boolean {
    const board = line.last.after;
    const king = board.king(other(line.pov));
    if (!king) return false;
    for (const checker of board.checkers()) {
        if (board.at(checker)?.role !== 'n') continue;
        for (const [escape] of allSquaresNear(king)) {
            if (escape === king) continue;
            const blocker = board.at(escape);
            if (!blocker || blocker.side === line.pov) return false;
        }
        return true;
    }
    return false;
}

export function mateIn(line: TacticalLine): Theme | null {
    if (!line.last.mate) return null;
    const moves = Math.floor(line.nodes.length / 2);
    return moves === 1 ? 'mateIn1' : moves === 2 ? 'mateIn2' : moves === 3 ? 'mateIn3' : moves === 4 ? 'mateIn4' : 'mateIn5';
}

