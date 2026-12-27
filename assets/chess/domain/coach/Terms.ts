/**
 * The moves and the words of the game in Michel's lines, set apart (assets/styles/michel.css, « .term »): a fork, a pin, mate, a
 * sacrifice… wherever he speaks (puzzles, reviews, lessons), without each line having to mark them.
 *
 * Only the words lying bare in the line are marked: a word already inside a tag (a move in <strong>, a tone in
 * <b class="tone-threat">, a link) keeps its own look. The longer names come first (« échec et mat » before
 * « échec », « mat du couloir » before « mat »).
 */
const TERMS = [
    'échec et mat', 'échec double', 'échec à la découverte', 'attaque à la découverte', 'attaque double',
    'mat du couloir', 'mat à l’étouffée', 'mat en \\d', 'coup intermédiaire', 'coup tranquille', 'coup du berger',
    'prise en passant', 'petit roque', 'grand roque', 'sous-promotion', 'pion passé', 'pions passés', 'pion isolé',
    'pions doublés', 'colonne ouverte', 'grande diagonale', 'roi exposé', 'pièce en prise', 'pièce piégée',
    'rayons X', 'éliminer le défenseur',
    'fourchettes?', 'clouages?', 'cloué(?:e|s|es)?', 'enfilades?', 'déviations?', 'attractions?', 'interceptions?',
    'dégagements?', 'sacrifices?', 'zugzwang', 'fianchetto', 'gambits?', 'tempos?', 'opposition', 'promotion',
    'roques?', 'échec', 'mat', 'pat',
];

/** A term is a whole word, never a piece of one (« mat » in « matériel »); after an apostrophe, a word starts (« l’échec »). */
const LETTER = '[\\p{L}\\p{N}-]';
const PATTERN = new RegExp(`(?<!${LETTER})(${TERMS.join('|')})(?!${LETTER})`, 'giu');
const TAG = /(<[^>]+>)/;
/** A move as Michel writes it (« Cf3 », « 4.Dxf7# », « 3… Cf6 », « O-O », « exd8=D+ »), in French or in English letters. */
const MOVE = /^(?:\d+(?:\.\.\.|\.…|…|\.)\s?)?(?:[RDTFCKQBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[DTFCQRBN])?|[O0]-[O0](?:-[O0])?)[+#]?[!?]{0,2}$/;
/** A move in bold becomes a move (its tile), in the colour of its arrow when it has one; other bold words stay only bold. */
const STRONG = /<strong(?: class="(tone-\w+)")?>([^<]*)<\/strong>/g;

export function markTerms(html: string): string {
    let depth = 0;
    return html
        .replace(STRONG, (whole, tone: string | undefined, text: string) => (MOVE.test(text.trim()) ? `<strong class="move${tone ? ` ${tone}` : ''}">${text}</strong>` : whole))
        .split(TAG)
        .map((part) => {
            if (part.startsWith('<')) {
                // A void or self-closed tag opens nothing.
                if (/^<\//.test(part)) depth = Math.max(0, depth - 1);
                else if (!/\/>$/.test(part) && !/^<(br|img|wbr|hr)\b/i.test(part)) depth++;
                return part;
            }
            return depth > 0 ? part : part.replace(PATTERN, '<b class="term">$1</b>');
        })
        .join('');
}
