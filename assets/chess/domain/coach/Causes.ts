/**
 * Why a move is a mistake, as a coach sorts them: not what the engine reads in it, but the habit that was missing. Each
 * cause has its rule (Rules.ts), one sentence to take to the next game (the « blunder check » every coach teaches: checks,
 * captures, threats, and what the piece that moves was doing).
 */
export type Cause =
    /** The game is thrown away on the spot: the answer mates. */
    | 'mate'
    /** A won game given back: stalemate, a drawn ending. */
    | 'wasted'
    /** A piece put where it is taken. */
    | 'enPrise'
    /** A capture that costs more than it takes. */
    | 'exchange'
    /** It was attacked, or threatened, already. */
    | 'threat'
    /** The piece that moved (or was taken) was guarding something, or closing a line. */
    | 'guard'
    /** A pinned piece moved, or was counted on. */
    | 'pinned'
    /** Two targets at once: a fork, a skewer, a discovered attack. */
    | 'double'
    /** A piece with no square left. */
    | 'trapped'
    /** The king without shelter. */
    | 'king'
    /** Moves lost: a piece chased, pieces still at home. */
    | 'time'
    /** The technique of an ending. */
    | 'endgame'
    /** Something was there to take. */
    | 'chance'
    /** Nothing a club player could have told himself: better said than made up. */
    | 'subtle';
