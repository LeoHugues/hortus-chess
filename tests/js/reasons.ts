import type { Cause } from '../../assets/chess/domain/coach/Causes.ts';
import type { Square } from '../../assets/chess/domain/types.ts';

/**
 * What a coach answers to « pourquoi est-ce une erreur ? », for each moment kept in fixtures/moments.json: the cause, the
 * pieces it is about, the moves he would show. Not the sentence: Michel is free to say it his way.
 *
 * Judged by hand, one position at a time, with the engine's lines beside. Where two reasons are as good as each other, both
 * are listed; `subtle` is for the moves no one could explain to a club player in a sentence, and then Michel must say so.
 *
 * The games are between the app's bots, « a45 » a real one, « ecole » the classic mistakes of the beginner's books, « lichess »
 * a wrong move of a real puzzle (tagger.test.ts has them), as if it had been played in a game.
 */
export interface Expected {
    /** The causes accepted for the first reason, the best one first. */
    causes: readonly Cause[];
    /** Pieces the reason must be about, by their squares. */
    pieces?: readonly Square[];
    /** Moves the reason must name (one of each group). */
    names?: ReadonlyArray<string | readonly string[]>;
    /** What it costs, or what it would have won, in words. */
    says?: RegExp;
    /** The coach's own words. */
    coach: string;
}

export const REASONS: Readonly<Record<string, Expected>> = {
    // —— Games between bots ——
    'basile-margaux/5.Re2': {
        causes: ['chance', 'king'], names: ['Cxc3'],
        coach: 'Il venait de prendre en c3 : il fallait reprendre. Et ton roi, qui a bougé, ne pourra plus roquer.',
    },
    'capucine-gaspard/7.Dxf6': {
        causes: ['exchange'], pieces: ['f6'], names: ['Fxf6'], says: /ta dame contre un cavalier/,
        coach: 'Le cavalier f6 était défendu par le fou g7 : ta dame contre un cavalier.',
    },
    'capucine-leon/6…Ch5': {
        causes: ['chance'], pieces: ['c4'], names: ['bxc4'], says: /fou/,
        coach: 'Son fou c4 était à prendre avec ton pion b5. Il a le temps de le sauver, et en attaquant ton cavalier.',
    },
    'capucine-leon/8.Ca4': {
        causes: ['chance', 'subtle'], names: ['Ce4'],
        coach: 'En e4, le cavalier restait au centre et tu gagnais le cavalier h5. Au bord, il ne menace plus rien.',
    },
    'capucine-leon/10.Ff4': {
        causes: ['subtle'],
        coach: 'Le pion c2 tombe aussi après le meilleur coup : la différence est trop fine pour être expliquée.',
    },
    'capucine-leon/11.Cf3': {
        causes: ['time', 'king'], pieces: ['d4'], names: ['Fc5'],
        coach: 'Fc5 chasse ta dame, puis De4+ empêche ton roi de roquer.',
    },
    'capucine-leon/11…d6': {
        causes: ['double', 'guard'], pieces: ['h8'], names: ['exd6'], says: /tour/,
        coach: 'Son pion prend et ouvre la diagonale de sa dame, qui attaque g7 et ta tour h8.',
    },
    'gaspard-capucine/10…Cd5': {
        causes: ['enPrise'], pieces: ['d5'], names: ['exd5'], says: /cavalier/,
        coach: 'Tu poses ton cavalier là où son pion e4 le prend.',
    },
    'gaspard-gaspard/17…Tb8': {
        causes: ['double'], pieces: ['b8'], names: ['Tcd1', 'Fg3'], says: /ta tour contre un fou/,
        coach: 'Tcd1 chasse ta dame en c7, puis Fg3 l’attaque avec ta tour b8 juste derrière : c’est une enfilade.',
    },
    'gaspard-gaspard/18.Rh1': {
        causes: ['chance'], pieces: ['b8'], names: ['Tcd1', 'Fg3'], says: /une tour contre un fou/,
        coach: 'Tcd1 chassait sa dame, puis Fg3 l’attaquait avec sa tour b8 juste derrière.',
    },
    'gaspard-gaspard/18…De7': {
        causes: ['double', 'king', 'pinned'], names: ['Ce5'],
        coach: 'Ce5 menace Cc6, une fourchette sur ta dame et ta tour, puis Fxf6 abîme l’abri de ton roi.',
    },
    'gaspard-gaspard/19.e4': {
        causes: ['chance'], names: ['Ce5'],
        coach: 'Ce5 menaçait Cc6, une fourchette sur sa dame et sa tour.',
    },
    'gaspard-gaspard/32.Tc1': {
        causes: ['threat'], pieces: ['f5'], names: ['exf5'], says: /tour/,
        coach: 'Ta tour f5 était attaquée par son pion e6 : il la prend.',
    },
    'gaspard-gaspard/33.De3': {
        causes: ['chance'], pieces: ['e7'], names: ['Cd5'], says: /fou/,
        coach: 'Cd5 attaquait sa dame et son fou e7 en même temps : tu gagnais le fou.',
    },
    'gaspard-ines/30.Fxe5': {
        causes: ['exchange'], pieces: ['e5'], names: ['fxe5'], says: /ton fou contre un pion/,
        coach: 'Le pion e5 était défendu par le pion f6 : ton fou contre un pion.',
    },
    'gaspard-ines/31…Tg8': {
        causes: ['threat', 'double'], names: ['hxg6+'],
        coach: 'Il menaçait hxg6+, qui attaque ta dame et ton roi. Après Txg6, Cxe5 recommence avec ta dame et ta tour.',
    },
    'gaspard-ines/35.Cxa5': {
        causes: ['chance'], pieces: ['g6'], names: ['Tg1'],
        coach: 'Tg1 clouait son cavalier g6 sur son roi : c’est là qu’était l’attaque, pas en a5.',
    },
    'gaspard-ines/37…Rf6': {
        causes: ['double', 'king', 'trapped'], names: ['Ce3'],
        coach: 'Ton roi sort de son abri : Ce3 menace Cd5+, une fourchette sur ton roi et ta dame.',
    },
    'gaspard-ines/38…Tg7': {
        causes: ['threat'], pieces: ['f6', 'f4'], names: ['Cd5+'], says: /ta dame contre un cavalier/,
        coach: 'Il menaçait Cd5+, une fourchette sur ton roi et ta dame.',
    },
    'gaspard-ines/40.Th7': {
        causes: ['enPrise'], pieces: ['h7'], names: ['Txh7'], says: /tour/,
        coach: 'Tu poses ta tour là où la sienne la prend. Et sa dame f4 était à prendre.',
    },
    'gaspard-margaux/7…Cf6': {
        causes: ['double', 'threat'], pieces: ['e8', 'b4'], names: ['Da4+'],
        coach: 'Da4+ attaque ton roi et ton fou b4 en même temps. Il fallait d’abord échanger ce fou.',
    },
    'gaspard-margaux/9.Fb5': {
        causes: ['chance', 'subtle'], names: ['Fa6'],
        coach: 'Fa6 attaquait b7, le pion qui défend le cavalier c6. Pas facile à voir.',
    },
    'gaspard-margaux/14…Fd5': {
        causes: ['time', 'trapped'], pieces: ['d5'], names: ['e4'],
        coach: 'e4 chasse ton fou : il gagne du temps et du terrain.',
    },
    'gaspard-margaux/23.De2': {
        causes: ['chance'], pieces: ['c4'], names: ['Cxc4'],
        coach: 'Le pion c4 était à prendre : si sa dame reprend, ta tour la prend.',
    },
    'gaspard-margaux/23…Db2': {
        causes: ['subtle'],
        coach: 'Le pion c4 tombe dans les deux cas : rien à expliquer.',
    },
    'gaspard-margaux/26.Cc4': {
        causes: ['chance'], pieces: ['g5'], names: ['hxg5'], says: /pion/,
        coach: 'hxg5 gagnait un pion : s’il reprend, Txg5+ et la colonne g est à toi.',
    },
    'gaspard-margaux/26…Db1': {
        causes: ['king', 'chance'], names: ['Dxe2+'],
        coach: 'Il fallait échanger les dames : sans elles, plus d’attaque contre ton roi.',
    },
    'gaspard-margaux/27…e5': {
        causes: ['double', 'threat', 'king'], pieces: ['b1'], names: ['Txg5+', 'Txb1'], says: /ta dame contre une tour/,
        coach: 'Txg5+ met sa tour à l’abri avec échec, puis l’autre prend ta dame b1.',
    },
    'gaspard-margaux/30.Txb1': {
        causes: ['threat', 'exchange'], pieces: ['e3'], names: ['Txb1+', 'Txe3+'],
        coach: 'Ta dame e3 était attaquée, elle l’est toujours : il reprend avec échec, puis il la prend.',
    },
    'ines-basile/8.e5': {
        causes: ['threat'], pieces: ['h4'], names: ['gxh4'], says: /fou/,
        coach: 'Ton fou h4 était attaqué par son pion g5 : il le prend.',
    },
    'ines-basile/8…d5': {
        causes: ['chance'], pieces: ['h4'], names: ['gxh4'], says: /fou/,
        coach: 'Son fou h4 était à prendre avec ton pion g5.',
    },
    'ines-basile/9.exf6': {
        causes: ['chance', 'threat'], names: [['Cxg5', 'gxh4']],
        coach: 'Cxg5 gagnait un pion et sauvait ton fou h4 : s’il reprend, Fxg5 cloue son cavalier f6 sur sa dame.',
    },
    'ines-basile/23…Dd8': {
        causes: ['chance'], pieces: ['d4'], names: ['Dxd4'], says: /pion/,
        coach: 'Son pion d4 n’était pas défendu : ta dame pouvait le prendre.',
    },
    'ines-basile/26.d5': {
        causes: ['king', 'chance'], names: [['De3+', 'Dxb6']],
        coach: 'Ton roi est resté au centre : De3+, et il te donne échec sur échec. Il fallait échanger les dames.',
    },
    'leon-capucine/3.Cf4': {
        causes: ['enPrise'], pieces: ['f4'], names: ['exf4'], says: /cavalier/,
        coach: 'Tu poses ton cavalier là où son pion e5 le prend.',
    },
    'margaux-basile/12…Tg8': {
        causes: ['threat'], pieces: ['e5'], names: ['Dxe5'], says: /cavalier/,
        coach: 'Ton cavalier e5 était attaqué. Tu attaques sa dame, mais elle le prend en s’en allant.',
    },
    'margaux-basile/13.Dxg8': {
        causes: ['king', 'chance', 'subtle'], names: [['Cg4+', 'Dxe5']],
        coach: 'Tu gagnes une tour, c’est très bien aussi. Dxe5 prenait le cavalier qui vient donner échec.',
    },
    'margaux-gaspard/12…Fxc3': {
        causes: ['guard', 'double', 'king'], pieces: ['h8'], names: ['Dxc3'],
        coach: 'Ton fou gardait la grande diagonale : sans lui, Dxc3 attaque ta tour h8 et ton roi doit sortir.',
    },
    'margaux-gaspard/15.Cb6+': {
        causes: ['chance'], pieces: ['h8'], names: ['Cxe7+', 'Cxg6'],
        coach: 'Tu gagnes la qualité, mais Cxe7+ puis Cxg6 attaquait sa dame et sa tour h8.',
    },
    'margaux-gaspard/19.Cb4': { causes: ['subtle'], coach: 'Aucune raison simple : la position reste bonne, un peu moins qu’avant.' },
    'margaux-gaspard/19…Te8': { causes: ['subtle'], coach: 'Aucune raison simple : une défense un peu moins précise qu’une autre.' },
    'margaux-gaspard/20.Rb1': { causes: ['subtle'], coach: 'Aucune raison simple : un coup de prudence, le moteur voulait échanger d’abord.' },
    'margaux-gaspard/25…Dc8': {
        causes: ['guard'], pieces: ['d5'], names: ['Dxd5'], says: /cavalier/,
        coach: 'Ta dame défendait ton cavalier d5 : en partant, elle l’abandonne.',
    },
    'margaux-margaux/13…Ff5': {
        causes: ['enPrise'], pieces: ['f5'], names: ['exf5'], says: /fou/,
        coach: 'Tu poses ton fou là où son pion e4 le prend.',
    },

    // —— Read last, once everything else was settled ——
    'capucine-ines/8…gxf6': {
        // The pawns are an idea of their own (Reasoning.ts), said when no blow explains the mistake.
        causes: ['subtle'], names: ['Cxf6'], says: /pions f sont doublés.*Cxf6 reprend avec ton cavalier/,
        coach: 'Il fallait reprendre avec le cavalier : là, tes pions f sont doublés et ton roi n’a plus d’abri de ce côté.',
    },
    'capucine-ines/15.Dxd6+': {
        causes: ['exchange'], pieces: ['d6'], names: ['cxd6'], says: /ta dame contre un pion/,
        coach: 'Le pion d6 était défendu par le pion c7 : ta dame contre un pion.',
    },
    'capucine-leon-2/5…Fa3': {
        causes: ['enPrise'], pieces: ['a3'], names: ['bxa3'],
        coach: 'Tu poses ton fou là où son pion b2 le prend. Et ton cavalier f6 est attaqué par dxe5 en plus.',
    },
    'capucine-leon-2/10…Te6': {
        causes: ['guard'], pieces: ['a5'], names: ['Dxa5'], says: /cavalier a5/,
        coach: 'Ta tour a6 défendait ton cavalier a5 : sans elle, sa dame le prend.',
    },
    'capucine-leon-2/15…Re8': {
        causes: ['mate'], names: ['De7#'], says: /mat/,
        coach: 'De7 est mat.',
    },
    'basile-leon/14.Tae1': {
        causes: ['subtle'],
        coach: 'Le pion b2 est à une case de la promotion : ta tour devait rester sur la colonne. e6, lui, arrive dans tous les cas.',
    },
    'basile-leon/14…Fc8': {
        causes: ['chance'], pieces: ['h4'], names: ['e6'],
        coach: 'e6 ouvrait la diagonale de ta dame sur son cavalier h4.',
    },
    'gaspard-capucine-2/3.c4': {
        causes: ['threat'], pieces: ['d4'], names: ['Cxd4'],
        coach: 'Ton pion d4 était attaqué deux fois et défendu une seule fois.',
    },
    'gaspard-capucine-2/4…Cxd4': {
        causes: ['guard'], pieces: ['b4'], names: ['Fxb4'], says: /ton fou contre un pion/,
        coach: 'Ton cavalier c6 défendait ton fou b4 : en partant, il le laisse à son fou.',
    },
    'gaspard-margaux-2/13.Fg5': {
        causes: ['threat', 'double'], pieces: ['c4', 'e5'], names: ['Fxc4', 'Dc7'],
        coach: 'Il menaçait Fxc4 : si tu reprends, Dc7 attaque ton fou et ton pion e5 en même temps.',
    },
    'ines-capucine/18…Db6+': {
        causes: ['chance'], pieces: ['d1'], names: ['Cxd1'], says: /tour/,
        coach: 'Sa tour d1 était à prendre avec ton cavalier.',
    },
    'margaux-gaspard-2/14…Cd5': {
        causes: ['enPrise'], pieces: ['d5'], names: ['Fxd5'], says: /cavalier/,
        coach: 'Tu poses ton cavalier là où son fou le prend.',
    },
    'leon-gaspard/6.Db3': {
        causes: ['enPrise'], pieces: ['b3'], names: ['cxb3'], says: /dame/,
        coach: 'Tu poses ta dame là où son pion la prend.',
    },

    // —— A real game (correspondence, 1.d4 Cf6 2.Ff4) ——
    'a45/6…O-O-O': {
        causes: ['time'], pieces: ['c6'], names: ['d5'],
        coach: 'd5 chasse ton cavalier c6 : il gagne du temps et de la place.',
    },
    'a45/7.Cc3': {
        causes: ['chance'], pieces: ['c6'], names: ['d5'],
        coach: 'd5 chassait son cavalier c6 : tu gagnais du temps et de la place.',
    },
    'a45/8.dxe5': {
        causes: ['threat'], pieces: ['f4'], names: ['dxe5'],
        coach: 'Son pion e5 attaquait ton fou f4. Tu prends, il reprend, et ton fou est toujours attaqué.',
    },
    'a45/9…Txd7': {
        causes: ['threat', 'guard'], pieces: ['e5'], names: ['Cxe5'], says: /pion/,
        coach: 'Ton pion e5 était attaqué deux fois. En reprenant avec le cavalier, tu le défendais.',
    },
    'a45/11…Fb4': {
        causes: ['threat', 'guard'], pieces: ['f6', 'g4'], names: ['Fxf6', 'Fxg4'], says: /fou/,
        coach: 'Ton cavalier f6 protège ton fou g4. Il menaçait de le prendre : si tu reprends, le fou n’a plus de défenseur.',
    },

    // —— The classic mistakes ——
    'ecole-berger/3…Cf6': {
        causes: ['mate', 'threat'], pieces: ['f7'], names: ['Dxf7#'], says: /mat/,
        coach: 'Tu attaques sa dame, mais elle menaçait mat en f7 avec le fou.',
    },
    'ecole-pion-defendu/4.Cxe5': {
        causes: ['exchange'], pieces: ['e5'], names: ['Cxe5'], says: /ton cavalier contre un pion/,
        coach: 'Le pion e5 était défendu par le cavalier c6 : ton cavalier contre un pion.',
    },
    'ecole-attaque-ignoree/2…h6': {
        causes: ['threat'], pieces: ['f6'], names: ['exf6'], says: /cavalier/,
        coach: 'Son pion e5 attaquait ton cavalier f6 : il fallait le bouger.',
    },
    'ecole-petroff/4…Cf6': {
        causes: ['double'], pieces: ['d8'], names: ['Cc6+'], says: /ta dame/,
        coach: 'La colonne e est ouverte sur ton roi : Cc6+ découvre l’échec de sa dame et attaque la tienne.',
    },
    'ecole-diagonale/5…cxb5': {
        causes: ['guard', 'double'], pieces: ['a8'], names: ['Df3'],
        coach: 'En prenant, ton pion ouvre la grande diagonale : Df3 attaque ta tour a8, que rien ne défend.',
    },
    'ecole-deux-pieces/7.Cxf7': {
        causes: ['exchange'], pieces: ['f7'], names: ['Txf7'], says: /deux pièces contre une tour et un pion/,
        coach: 'Deux pièces contre une tour et un pion : en début de partie, les deux pièces sont plus fortes.',
    },
    'ecole-arche/9.Dd5': {
        causes: ['trapped', 'time'], pieces: ['b3'], names: ['Fe6', 'c4'],
        coach: 'Fe6 chasse ta dame, puis c4 enferme ton fou b3 : c’est l’arche de Noé.',
    },
    'ecole-dame-gourmande/4…Dxb2': {
        causes: ['double', 'threat', 'time'], pieces: ['e8', 'a8'], names: ['Cxd5', 'Cc7+'],
        coach: 'Pion empoisonné : ta dame est loin, et Cxd5 menace Cc7+, une fourchette sur ton roi et ta tour.',
    },
    'ecole-dame-promenee/4…Dg5': {
        causes: ['time'], pieces: ['g5'], names: ['Cf3'],
        coach: 'Cf3 chasse ta dame : il sort une pièce pendant que tu rejoues la même.',
    },
    'ecole-dame-en-prise/3.d3': {
        causes: ['chance'], pieces: ['g5'], names: ['Cxg5'], says: /dame/,
        coach: 'Sa dame g5 était à prendre avec ton cavalier.',
    },
    'ecole-blackburne/4.Cxe5': {
        causes: ['double'], pieces: ['e5', 'g2'], names: ['Dg5'],
        coach: 'Dg5 attaque ton cavalier e5 et ton pion g2 en même temps.',
    },
    'ecole-legal/4…g6': {
        causes: ['double', 'threat', 'pinned'], pieces: ['g4'], names: ['Cxe5'],
        coach: 'Cxe5 : en partant, son cavalier découvre sa dame sur ton fou g4, que rien ne défend.',
    },
    'ecole-legal/5…Fxd1': {
        causes: ['mate'], names: ['Fxf7+', 'Cd5#'], says: /mat/,
        coach: 'Tu prends sa dame, et tu te fais mater : Fxf7+, puis Cd5.',
    },
    'ecole-opera/6…Cf6': {
        causes: ['double'], pieces: ['b7', 'f7'], names: ['Db3'], says: /pion/,
        coach: 'Db3 attaque f7, avec son fou, et b7 en même temps : tu ne peux pas défendre les deux pions.',
    },
    'ecole-opera/9…b5': {
        causes: ['king'], names: ['Cxb5'],
        coach: 'Ton roi est resté au centre : Cxb5 donne une pièce pour ouvrir les lignes sur lui.',
    },
    'ecole-foie-frit/5…Cxd5': {
        causes: ['double', 'king'], pieces: ['d8', 'h8'], names: ['Cxf7'],
        coach: 'Cxf7 attaque ta dame et ta tour h8 ; si ton roi le prend, il sort au milieu de l’échiquier.',
    },
    'ecole-londres/7…Dxb2': {
        causes: ['exchange'], pieces: ['b2'], names: ['Dxb2'], says: /ta dame contre un pion/,
        coach: 'Le pion b2 était défendu par sa dame : ta dame contre un pion.',
    },
    'ecole-clouage/1.Cg5': {
        causes: ['pinned'], pieces: ['d1'], names: ['Fxd1'], says: /dame/,
        coach: 'Ton cavalier f3 était cloué sur ta dame : en partant, il la laisse en prise.',
    },
    'ecole-couloir/1…Tb2': {
        causes: ['mate', 'guard'], names: ['Td8#'], says: /mat du couloir/,
        coach: 'Ta tour gardait la dernière rangée : sans elle, Td8 est mat, le mat du couloir.',
    },
    'ecole-mat-manque/1.h3': {
        causes: ['chance'], names: ['Ta8#'], says: /mat du couloir/,
        coach: 'Il y avait mat en un : Ta8, le mat du couloir.',
    },
    'ecole-opposition/1.e5': {
        causes: ['endgame'], names: ['Rd6'],
        coach: 'Le roi d’abord, le pion ensuite : là, son roi se met devant ton pion et c’est nul.',
    },
    'ecole-pat/1.Dg6': {
        causes: ['wasted'], says: /pat/,
        coach: 'Son roi n’a plus un seul coup et n’est pas en échec : c’est pat, partie nulle.',
    },

    // —— Wrong moves of real puzzles ——
    'lichess-DzdfL/a8=D': {
        causes: ['wasted'], says: /cavalier c8.*cloué[\s\S]*pat/,
        coach: 'Ta dame cloue son cavalier sur son roi, et son roi n’a plus de case : c’est pat. Une tour gagnait.',
    },
    'lichess-i6rNU/Rxh4': {
        causes: ['endgame'], pieces: ['b7'], names: ['Th8+', 'b8=D'], says: /dame/,
        coach: 'Sa tour donne échec et s’écarte : son pion b7 devient une dame.',
    },
    'lichess-KnAMG/Dxh6': {
        causes: ['threat'], pieces: ['f5'], names: ['Txf5'], says: /tour/,
        coach: 'Ta tour f5 était attaquée, et ta dame la défendait à peine : tu prends le cavalier, il prend la tour.',
    },
};
