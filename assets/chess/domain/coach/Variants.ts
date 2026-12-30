import type { CoachName, Each } from './Voice.ts';

/**
 * The same thing said another way, so that a player does not read the same sentence game after game. The first wording of a
 * line is the one the coach has always had, the one the tests read back on the board; the others say as much and no more.
 *
 * In a wording: {a} to {d} a piece (« ton fou f4 »), its capital for the start of a sentence; {m}, {n}, {o} a move; {u}, {w} what
 * is won or given (« un pion »); {s} squares; {t} « coup » or « temps »; {p} « tes » or « ses »; {q} « ton » or « son »;
 * {g} « les cavaliers », {h} « cavaliers »; {l} « le » or « la », a piece just named; {x} one square, {y} « une case » or « des cases »;
 * {k}, {j} « deux fois »; {v} « tu gagnes » or « il gagne »; {a:il|elle} follows the gender of the piece. [ ] are the words in colour.
 */
type Line = readonly [known: string, ...others: string[]];

const MICHEL: readonly Line[] = [
    ['Il reprend, et {a} attaque [toujours] {b}.', 'Il reprend, et {b} est [toujours] {b:attaqué|attaquée} par {a}.', 'Il a repris. Regarde {a} : {a:il|elle} attaque [encore] {b}.'],
    ['{A} doit fuir quand même : {q} échange n’a [rien réglé].', 'Il faut encore sauver {a} : {q} échange n’a [rien changé].', '{A} doit s’en aller malgré tout : {q} échange n’a [rien arrangé].'],
    ['{m} met {a} à l’abri, et cloue {b} sur {c}.', 'Avec {m}, {a} est à l’abri, et {b} est {b:cloué|clouée} sur {c}.', '{m} met {a} à l’abri. Et en plus, {b} est {b:cloué|clouée} sur {c}.'],
    ['{A} reprend.', '{A} reprend aussitôt.', 'Et {a} reprend.'],
    ['Si tu reprends ({m}), il reprend aussi ({n}) : [tu perds {a} contre {u}].', 'Tu peux reprendre ({m}), mais il reprend aussi ({n}) : [tu perds {a} contre {u}].', 'Reprendre ({m}) ne suffit pas, il reprend aussi ({n}) : [tu perds {a} contre {u}].'],
    ['{m} échange {g}, et {a} reste à l’abri.', 'Avec {m}, {g} s’échangent, et {a} ne risque rien.', 'Échange {g} avec {m} : {a} reste à l’abri.'],
    ['{m} attaque {d} [en même temps].', '[D’un seul coup], {m} attaque {d}.', '{m} vise [deux cibles à la fois] : {d}.'],
    ['Si tu joues {m}, {n} prend {a} avec [échec] : [{u} de {u:perdu|perdue}].', 'Tu peux jouer {m}, mais {n} prend {a} avec [échec] : [{u} de {u:perdu|perdue}].', 'Joue {m} si tu veux : {n} prend {a} avec [échec], et [tu perds {u}].'],
    ['{m} défend {a}, et la fourchette ne marche plus.', 'Avec {m}, {a} est {a:défendu|défendue}, et la fourchette ne marche plus.', '{m} protège {a} : la fourchette tombe à l’eau.'],
    ['{m} attaquait {a}.', 'Avec {m}, {a} était {a:attaqué|attaquée}.', 'Il y avait {m}, qui attaquait {a}.'],
    ['{m} attaque {a}.', 'Avec {m}, {a} est {a:attaqué|attaquée}.', 'Regarde {m} : ce coup attaque {a}.'],
    ['{A} s’en allait ({m}), et {n} l’attaquait, avec {b} [juste derrière].', '{A} partait ({m}), mais {n} l’attaquait, et {b} était [juste derrière].', 'Après {m}, {n} attaquait {a}, avec {b} [juste derrière].'],
    ['{A} s’en va ({m}), et {n} l’attaque, avec {b} [juste derrière].', '{A} part ({m}), mais {n} l’attaque, et {b} est [juste derrière].', 'Après {m}, {n} attaque {a}, avec {b} [juste derrière].'],
    ['[Tu gagnais {u} contre {w}].', 'Au bout du compte, [tu gagnais {u} contre {w}].', 'Fais le compte : [tu gagnais {u} contre {w}].'],
    ['[Tu gagnes {u} contre {w}].', 'Au bout du compte, [tu gagnes {u} contre {w}].', 'Fais le compte : [tu gagnes {u} contre {w}].'],
    ['{m} : {a} est en échec, et {p} propres pions l’enferment.', '{m}, échec : {a} est enfermé derrière {p} propres pions.', 'Avec {m}, {a} est en échec, et {p} propres pions lui barrent la sortie.'],
    ['C’est le [mat du couloir].', 'On appelle ça le [mat du couloir].', 'Ce mat a un nom : le [mat du couloir].'],
    ['Avec {m}, s’il joue {n}, {o} [prend] {a} : le [mat est paré].', 'Après {m}, il peut jouer {n} : {o} [prend] {a}, et le [mat est paré].', '{m} [pare le mat] : s’il joue {n}, {o} [prend] {a}.'],
    ['{A} ne peut aller [nulle part] : {b} garde {s}.', '{A} n’a [plus une seule case] : {b} garde {s}.', '{B} garde {s} : {a} n’a [nulle part] où aller.'],
    ['Il n’est pas en échec : c’est [pat], partie nulle.', 'Mais il n’est pas en échec : c’est [pat], et la partie est nulle.', 'Sans échec, ce n’est pas mat : c’est [pat], partie nulle.'],
    ['{m} : {a} est en échec, et il ne peut pas prendre {b}, que {c} protège.', '{m}, échec : {a} ne peut pas prendre {b}, {c} {b:le|la} protège.', '{m} : {a} est en échec, et {c} protège {b}, impossible à prendre.'],
    ['C’est [mat].', 'Et c’est [mat].', 'C’est bien [mat].'],
    ['{A} [attaquait] {b}.', '{B} était [{b:attaqué|attaquée}] par {a}.', 'Regarde {b} : {a} l’[attaquait].'],
    ['{A} prenait {b}.', 'Et {a} prenait {b}.', '{A} pouvait prendre {b}.'],
    ['Même s’il reprenait ({m}), [tu gagnais {u} contre {w}].', 'Il pouvait reprendre ({m}), mais [tu gagnais {u} contre {w}].', 'S’il reprenait ({m}), le compte restait bon : [{u} contre {w}].'],
    ['{m} prend {a} : [{u} de {u:gagné|gagnée}].', 'Avec {m}, tu prends {a} : [{u} de {u:gagné|gagnée}].', '{m} prend {a}, et [tu gagnes {u}].'],
    ['{A} reprend : [tu perds {b} contre {u}].', '{A} reprend, et [tu as perdu {b} contre {u}].', '{A} reprend. Fais le compte : [{b} contre {u}].'],
    ['{m} prépare {n}.', '{m} prépare la suite : {n}.', 'Joue {m} d’abord. L’idée, c’est {n} ensuite.'],
    ['Plus simple, et presque aussi bon : {m}, qui sort {a}.', 'Il y a plus simple, et presque aussi bon : sors {a} avec {m}.', '{m}, qui sort {a}, est plus simple, et presque aussi bon.'],
    ['{A} prend {b}, [le défenseur] de {c}.', '{B} [défendait] {c}, et {a} {b:le|la} prend.', 'En prenant {b}, {a} enlève [le défenseur] de {c}.'],
    ['Si tu reprends ({m}), {n} prend {a} : [{u} de {u:perdu|perdue}].', 'Tu peux reprendre ({m}), mais {n} prend {a} : [{u} de {u:perdu|perdue}].', 'Reprendre ({m}) ne suffit pas : {n} prend {a}, et [tu perds {u}].'],
    ['{m} met {a} à l’abri.', 'Avec {m}, {a} est à l’abri.', '{m}, et {a} ne risque plus rien.'],
    ['{A} devait fuir : [un {t} de gagné pour toi].', '{A} devait s’en aller, et [tu gagnais un {t}].', 'Il devait sauver {a} : [un {t} de gagné pour toi].'],
    ['Il doit s’en occuper [tout de suite] : [un {t} de gagné pour toi].', 'Il doit répondre [tout de suite], et [tu gagnes un {t}].', 'Pas le choix, il doit réagir [tout de suite] : [un {t} de gagné pour toi].'],
    // What comes back most, from one game to the next.
    ['{A} [attaque] {b}.', '{B} est [{b:attaqué|attaquée}] par {a}.', 'Regarde {b} : {a} l’[attaque].'],
    ['[Bien vu], tu l’as joué !', 'C’est le coup que tu as joué, [bien vu] !', 'Tu l’as trouvé, [bien vu] !'],
    ['{m} est la meilleure réponse.', 'La meilleure réponse, c’est {m}.', 'Le mieux, c’est de répondre {m}.'],
    ['{m} était un peu plus précis, mais ton coup était presque aussi bon.', 'Il y avait un peu plus précis, {m}, mais ton coup le valait presque.', '{m} faisait un peu mieux, mais ton coup était presque aussi bon.'],
    ['Ton coup était presque aussi bon.', 'Ton coup le valait presque.', 'Ton coup n’était pas loin derrière.'],
    ['Il menace de prendre {a} ({m}).', 'Attention à {a} : il menace de {a:le|la} prendre ({m}).', 'Il veut prendre {a} ({m}).'],
    ['Tu menaces de prendre {a} ({m}).', 'Ta menace : prendre {a} ({m}).', 'Tu veux prendre {a} ({m}).'],
    ['Il pare ta menace ({m}).', 'Ta menace est parée ({m}).', 'Ta menace ({m}) ne marche plus : il la pare.'],
    ['Tu pares sa menace ({m}).', 'Sa menace est parée ({m}).', 'Sa menace ({m}) ne marche plus : tu la pares.'],
    ['{m} prend {a}, que rien ne défend : [{u} de {u:gagné|gagnée}].', '{A} n’est pas {a:défendu|défendue} : {m} {a:le|la} prend, et [tu gagnes {u}].', 'Rien ne défend {a}. {m} {a:le|la} prend : [{u} de {u:gagné|gagnée}].'],
    ['{m} donne [échec].', 'Avec {m}, c’est [échec].', '{m}, et c’est [échec].'],
    ['{A} n’est [pas {a:défendu|défendue}].', 'Rien ne [défend] {a}.', '{A} est [sans défense].'],
    ['{A} se met [à l’abri].', '{A} file [à l’abri].', 'Voilà {a} [à l’abri].'],
    ['{A} reprend : un [simple échange].', '{A} reprend, et c’est un [simple échange].', 'Et {a} reprend : un [simple échange].'],
    ['{A} prend {b}.', 'Et {a} prend {b}.', '{B} est {b:pris|prise} par {a}.'],
    ['{A} reprend {b}.', 'Et {a} reprend {b}.', '{B} est {b:repris|reprise} par {a}.'],
    ['{m} sort {a}, et contrôle {s}.', 'Avec {m}, {a} entre en jeu et contrôle {s}.', '{m} met {a} au travail : {a:il|elle} contrôle {s}.'],
    ['{A} [prend] {b}, qui n’était pas {b:défendu|défendue} : {v} {u}.', '{B} n’était pas {b:défendu|défendue} : {a} {b:le|la} [prend], et {v} {u}.', 'Rien ne défendait {b}. {A} {b:le|la} [prend] : {v} {u}.'],
    ['{A} [prend] {b}, qui n’était pas {b:défendu|défendue}.', '{B} n’était pas {b:défendu|défendue} : {a} {b:le|la} [prend].', 'Rien ne défendait {b}. {A} {b:le|la} [prend].'],
    ['{A} [prend] {b} : {v} {u}.', '{A} [prend] {b}, et {v} {u}.', 'Et {a} [prend] {b} : {v} {u}.'],
    ['{A} [prend] {b} : {v} {u} contre {w}.', '{A} [prend] {b}, et {v} {u} contre {w}.', 'Et {a} [prend] {b} : {v} {u} contre {w}.'],
    ['{A} [prend] {b} en échange.', 'En échange, {a} [prend] {b}.', '{B} est [{b:pris|prise}] en échange, par {a}.'],
    ['{m} [contrôle] {x}, au centre.', '{m} [surveille] {x}, une case du centre.', 'Au centre, {m} [contrôle] {x}.'],
    ['{m} active {a}.', 'Avec {m}, {a} se met au travail.', '{m} donne du jeu à {a}.'],
    ['{m} reprend : un [simple échange].', '{m} reprend, et c’est un [simple échange].', 'Et {m} reprend : un [simple échange].'],
    ['{m} défend {a}.', 'Avec {m}, {a} est {a:défendu|défendue}.', '{m} protège {a}.'],
    ['{m} [défend] {a}.', 'Avec {m}, {a} est [{a:défendu|défendue}].', '{m} [protège] {a}.'],
    ['{m} met {a} [à l’abri].', 'Avec {m}, {a} est [à l’abri].', '{m}, et {a} ne risque [plus rien].'],
    ['{A} prend {b}, et il ne peut pas reprendre : [{u} de {u:gagné|gagnée}].', '{A} prend {b}, et il n’a rien pour reprendre : [{u} de {u:gagné|gagnée}].', '{A} prend {b}. Il ne peut pas reprendre : [tu gagnes {u}].'],
    ['{A} prend {b}, et tu ne peux pas reprendre : [{u} de {u:perdu|perdue}].', '{A} prend {b}, et tu n’as rien pour reprendre : [{u} de {u:perdu|perdue}].', '{A} prend {b}. Tu ne peux pas reprendre : [tu perds {u}].'],
    ['S’il ne fait rien, {a} prend {b}, et il ne peut pas reprendre : [{u} de {u:gagné|gagnée}].', 'S’il laisse faire, {a} prend {b}, et il ne peut pas reprendre : [{u} de {u:gagné|gagnée}].', 'Si rien ne change, {a} prend {b}, et il ne peut pas reprendre : [{u} de {u:gagné|gagnée}].'],
    ['Si tu ne fais rien, {a} prend {b}, et tu ne peux pas reprendre : [{u} de {u:perdu|perdue}].', 'Si tu laisses faire, {a} prend {b}, et tu ne peux pas reprendre : [{u} de {u:perdu|perdue}].', 'Si rien ne change, {a} prend {b}, et tu ne peux pas reprendre : [{u} de {u:perdu|perdue}].'],
    ['S’il ne fait rien, {a} prend {b}.', 'S’il laisse faire, {a} prend {b}.', 'Si rien ne change, {a} prend {b}.'],
    ['Si tu ne fais rien, {a} prend {b}.', 'Si tu laisses faire, {a} prend {b}.', 'Si rien ne change, {a} prend {b}.'],
    ['{m} occupe le centre.', '{m} s’installe au centre.', '{m} tient le centre.'],
    ['{A} devient un [pion passé] : plus aucun pion ne peut l’arrêter.', 'Plus aucun pion ne peut arrêter {a} : c’est un [pion passé].', 'Voilà {a} devenu un [pion passé] : plus aucun pion ne peut l’arrêter.'],
    ['{A} s’écarte ({m}).', '{A} se décale ({m}).', '{A} s’en va ({m}).'],
    ['{m} [pare] l’échec.', 'Avec {m}, l’échec est [paré].', '{m} [met fin] à l’échec.'],
    ['Tu menaces de prendre {a}, qui n’est pas {a:défendu|défendue} ({m}).', '{A} n’est pas {a:défendu|défendue} : tu menaces de {a:le|la} prendre ({m}).', 'Rien ne défend {a}, et tu menaces de {a:le|la} prendre ({m}).'],
    ['Il menace de prendre {a}, qui n’est pas {a:défendu|défendue} ({m}).', '{A} n’est pas {a:défendu|défendue} : il menace de {a:le|la} prendre ({m}).', 'Rien ne défend {a}, et il menace de {a:le|la} prendre ({m}).'],
    ['{A} [occupe le centre].', '{A} [s’installe au centre].', 'Voilà {a} [au centre].'],
    ['Il vient de prendre {a} en [{x}].', 'Il a pris {a} en [{x}].', 'Regarde en [{x}] : il vient d’y prendre {a}.'],
    ['Tu viens de prendre {a} en [{x}].', 'Tu as pris {a} en [{x}].', 'Regarde en [{x}] : tu viens d’y prendre {a}.'],
    ['{m} : {a} est en échec, et toutes ses cases sont gardées.', '{m}, échec : {a} ne peut pas fuir, toutes ses cases sont gardées.', 'Avec {m}, {a} est en échec, et ses cases sont toutes gardées.'],
    ['{A} {l} [défend].', 'C’est {a} qui {l} [défend].', '{A} {l} [protège].'],
    ['Deux menaces à la fois, et [un seul coup] pour y répondre.', 'Il y a deux menaces, et [un seul coup] pour y répondre.', 'Deux menaces en même temps, et [un seul coup] pour répondre.'],
    ['{A} {l} prend : [{u} de {u:gagné|gagnée}].', 'Et {a} {l} prend : [{u} de {u:gagné|gagnée}].', '{A} {l} prend, et [tu gagnes {u}].'],
    ['{A} {l} prend : [{u} de {u:perdu|perdue}].', 'Et {a} {l} prend : [{u} de {u:perdu|perdue}].', '{A} {l} prend, et [tu perds {u}].'],
    ['{m} prend {a}, {a:attaqué|attaquée} {k} et {a:défendu|défendue} {j} : [{u} de {u:gagné|gagnée}].', '{m} prend {a}, {a:attaqué|attaquée} {k}, {a:défendu|défendue} {j} : [{u} de {u:gagné|gagnée}].', '{m} prend {a}, {a:attaqué|attaquée} {k}, {a:défendu|défendue} {j}, et [tu gagnes {u}].'],
    ['{A} prend {b}, {b:attaqué|attaquée} {k} et {b:défendu|défendue} {j}.', '{B} est {b:attaqué|attaquée} {k} et {b:défendu|défendue} {j} : {a} {b:le|la} prend.', 'Compte : {b} est {b:attaqué|attaquée} {k}, {b:défendu|défendue} {j}. {A} {b:le|la} prend.'],
    ['{A} prend {b} : un [simple échange].', '{A} prend {b}, et c’est un [simple échange].', 'Un [simple échange] : {a} prend {b}.'],
    ['{A} [entre en jeu] et contrôle {s}, {y} du centre.', '{A} [entre en jeu] : {a:il|elle} contrôle {s}, {y} du centre.', '{A} [se met au travail], et contrôle {s}, {y} du centre.'],
    ['{m} met [la pression] sur {a}.', 'Avec {m}, {a} est [sous pression].', '{m} [appuie] sur {a}.'],
    ['{m} attaque {a} : [un {t} de gagné].', 'Avec {m}, {a} est {a:attaqué|attaquée} : [un {t} de gagné].', '{m} vise {a} : [un {t} de gagné].'],
    ['{m} prend {a} avec [échec].', '{m} prend {a}, et c’est [échec].', 'Avec {m}, {a} est {a:pris|prise}, et c’est [échec].'],
    ['{A} [cloue] {b} sur {c}.', '{B} est [{b:cloué|clouée}] sur {c} par {a}.', 'Regarde {a} : {a:il|elle} [cloue] {b} sur {c}.'],
    ['{A} [cloue] {b} sur {c} : {b:il|elle} ne peut plus bouger.', '{B} est [{b:cloué|clouée}] sur {c} par {a} : {b:il|elle} ne peut plus bouger.', '{A} [cloue] {b} sur {c}, et {b:il|elle} ne peut plus bouger.'],
    ['{m} cloue {a} sur {b}.', 'Avec {m}, {a} est {a:cloué|clouée} sur {b}.', 'Grâce à {m}, {a} est {a:cloué|clouée} sur {b}.'],
    ['Tu reprends ({m}) : [tu perds {a} contre {u}].', 'Tu reprends ({m}), mais [tu perds {a} contre {u}].', 'Tu reprends ({m}). Fais le compte : [{a} contre {u}].'],
    ['Il reprend ({m}) : [tu gagnes {u} contre {w}].', 'Il reprend ({m}), mais [tu gagnes {u} contre {w}].', 'Il reprend ({m}). Fais le compte : [tu gagnes {u} contre {w}].'],
    ['Tu reprends ({m}) : un [simple échange].', 'Tu reprends ({m}), et c’est un [simple échange].', 'Et tu reprends ({m}) : un [simple échange].'],
    ['Il reprend ({m}) : un [simple échange].', 'Il reprend ({m}), et c’est un [simple échange].', 'Et il reprend ({m}) : un [simple échange].'],
    ['{m} prend {a}, qui attaquait {b}.', '{A} attaquait {b} : {m} {a:le|la} prend.', '{m} te débarrasse de {a}, qui attaquait {b}.'],
    ['{m} échange {g}.', 'Avec {m}, {g} s’échangent.', '{m}, et {g} s’échangent.'],
    ['{m} propose l’échange des {h}.', '{m} offre d’échanger les {h}.', 'Avec {m}, l’échange des {h} est proposé.'],
    ['{m} pousse {a} passé.', 'Avec {m}, {a} passé avance.', '{m} fait avancer {a} passé.'],
    ['{m} [ouvre la route] à {a}.', 'Avec {m}, la route de {a} est [ouverte].', '{m} [dégage la route] de {a}.'],
    ['{m} barre la route à {a}.', 'Avec {m}, la route de {a} est barrée.', '{m} se met sur la route de {a}.'],
    ['{m} sort {a}.', 'Avec {m}, {a} entre en jeu.', '{m} fait sortir {a}.'],
    ['{m} sort {a}, et attaque {b}.', 'Avec {m}, {a} entre en jeu et attaque {b}.', '{m} sort {a} en attaquant {b}.'],
    ['{m} lève le clouage de {a}.', 'Avec {m}, {a} n’est plus {a:cloué|clouée}.', '{m} libère {a} du clouage.'],
    ['Tu menaces {m}.', 'Ta menace, c’est {m}.', 'Tu veux jouer {m}.'],
    ['Il menace {m}.', 'Sa menace, c’est {m}.', 'Il veut jouer {m}.'],
    ['{m} occupe le centre, et attaque {a}.', '{m} s’installe au centre, et attaque {a}.', '{m} occupe le centre. Et en plus, {a} est {a:attaqué|attaquée}.'],
    ['Rien de grave.', 'Ce n’est pas grave.', 'Pas de quoi s’inquiéter.'],
    ['{A} n’a [plus d’abri].', '{A} est [à découvert].', 'Plus rien n’[abrite] {a}.'],
    ['{A} donne [échec].', 'C’est [échec], par {a}.', 'Et {a} donne [échec].'],
    ['Il n’a [qu’un coup] : {m}.', '[Un seul coup] lui reste : {m}.', 'Il est [obligé] de jouer {m}.'],
    ['Le roi [se met à l’abri] et la tour entre en jeu.', 'Le roi file [à l’abri], et la tour se met au travail.', 'D’un seul coup, le roi est [à l’abri] et la tour entre en jeu.'],
    ['{m} menace {n}, une [fourchette] sur {a} et {b}.', 'L’idée de {m} : {n}, une [fourchette] sur {a} et {b}.', '{m} prépare {n}, une [fourchette] sur {a} et {b}.'],
    ['{m} prend {a} et menace [mat] ({n}).', '{m} prend {a}, et le [mat] menace ({n}).', 'Avec {m}, {a} est {a:pris|prise}, et le [mat] menace ({n}).'],
    ['{m} menace [mat] ({n}).', 'Avec {m}, le [mat] menace ({n}).', 'L’idée de {m}, c’est le [mat] ({n}).'],
    ['{m} met {a} sur une [colonne ouverte].', 'Avec {m}, {a} se place sur une [colonne ouverte].', '{m} donne à {a} une [colonne ouverte].'],
    ['[Tu gagnes {u}].', 'Au bout du compte, [tu gagnes {u}].', 'Résultat : [tu gagnes {u}].'],
    ['{m} met {a} à l’abri avec échec.', 'Avec {m}, {a} est à l’abri, et c’est échec.', '{m} met {a} à l’abri, et donne échec en plus.'],
    ['{A} était [à prendre].', 'On pouvait [prendre] {a}.', 'Il y avait {a} [à prendre].'],
    // On mistakes.
    ['Si tu ne fais rien, {m} attaque {d} [en même temps].', 'Si tu laisses faire, {m} attaque {d} [en même temps].', 'Si rien ne change, {m} attaque {d} [en même temps].'],
    ['S’il ne faisait rien, {m} attaquait {d} [en même temps].', 'S’il laissait faire, {m} attaquait {d} [en même temps].', 'Si rien ne changeait, {m} attaquait {d} [en même temps].'],
    ['Tu dois t’en occuper [tout de suite].', 'Tu dois y répondre [tout de suite].', 'Pas le choix, tu dois réagir [tout de suite].'],
    ['Il devait s’en occuper [tout de suite].', 'Il devait y répondre [tout de suite].', 'Pas le choix, il devait réagir [tout de suite].'],
    ['{A} doit fuir : [un coup de perdu pour toi].', '{A} doit s’en aller : [un coup de perdu pour toi].', '{A} doit fuir, et [tu perds un coup].'],
    ['{m} était plus précis, mais l’avantage ne se voit que bien plus loin.', '{m} était plus précis, mais cela ne se voit que bien plus loin.', 'Il y avait plus précis, {m}, mais cela ne se voit que bien plus loin.'],
    ['Avec {m}, s’il joue {n}, {o} [prend] {a}.', 'Après {m}, s’il joue {n}, {o} [prend] {a}.', 'Avec {m}, si {n}, alors {o} [prend] {a}.'],
    ['Coup difficile à voir, passons.', 'Un coup difficile à trouver, passons.', 'Celui-là est difficile à voir, passons.'],
    ['Tu perds {a} contre {u}.', 'Au bout du compte, tu perds {a} contre {u}.', 'Résultat : tu perds {a} contre {u}.'],
    ['[Tu perds {a} contre {u}].', 'Au bout du compte, [tu perds {a} contre {u}].', 'Résultat : [tu perds {a} contre {u}].'],
    ['Il venait de prendre {a} en [{x}].', 'Il avait pris {a} en [{x}].', 'En [{x}], il venait de prendre {a}.'],
    ['{m} menace {n}.', 'L’idée de {m}, c’est {n}.', 'Après {m}, la menace est {n}.'],
    ['{m} menaçait {n}.', 'L’idée de {m}, c’était {n}.', 'Après {m}, la menace était {n}.'],
    ['{A} s’écarte ({m}), et {n} prend {b}.', '{A} se décale ({m}), et {n} prend {b}.', '{A} s’en va ({m}), et {n} prend {b}.'],
    ['{A} était {a:attaqué|attaquée} {k}, et {a:défendu|défendue} [{j}].', 'Compte : {a} était {a:attaqué|attaquée} {k}, {a:défendu|défendue} [{j}].', 'Fais le compte : {a} était {a:attaqué|attaquée} {k}, et {a:défendu|défendue} [{j}].'],
    ['{m} échange les dames : sans elles, plus d’attaque.', 'Avec {m}, les dames s’échangent : sans elles, plus d’attaque.', '{m} échange les dames, et sans elles, plus d’attaque.'],
    ['Même si tu reprends ({m}), [tu perds {a} contre {u}].', 'Tu peux reprendre ({m}), mais [tu perds {a} contre {u}].', 'Si tu reprends ({m}), [tu perds {a} contre {u}] quand même.'],
    ['{A} n’était [pas {a:défendu|défendue}].', 'Rien ne [défendait] {a}.', '{A} était [sans défense].'],
    ['{m} met {a} à l’abri, et tu ne perds pas de temps.', 'Avec {m}, {a} est à l’abri, et tu ne perds pas de temps.', '{m} met {a} à l’abri sans perdre de temps.'],
    ['{m} met {a} à l’abri, et {b} ne risque rien.', 'Avec {m}, {a} est à l’abri, et {b} ne risque rien.', '{m} met {a} à l’abri. Et {b} ne risque rien.'],
    ['{m} prend {a}.', 'Et {m} prend {a}.', 'Avec {m}, {a} est {a:pris|prise}.'],
    ['{m} reprend avec {a}.', '{m} : {a} reprend.', 'Avec {m}, c’est {a} qui reprend.'],
    ['{A} {l} prenait.', 'C’est {a} qui {l} prenait.', 'Et {a} {l} prenait.'],
    ['{A} {l} prenait : [tu gagnais {u}].', '{A} {l} prenait, et [tu gagnais {u}].', 'Et {a} {l} prenait : [tu gagnais {u}].'],
    ['S’il jouait {m}, {n} prenait {a} : [tu gagnais {u}].', 'Sur {m}, {n} prenait {a} : [tu gagnais {u}].', 'S’il jouait {m}, {n} prenait {a}, et [tu gagnais {u}].'],
    ['S’il joue {m}, {n} prend {a} : [{u} de {u:gagné|gagnée}].', 'Sur {m}, {n} prend {a} : [{u} de {u:gagné|gagnée}].', 'S’il joue {m}, {n} prend {a}, et [tu gagnes {u}].'],
    ['Tu poses {a} en {x}, où {b} {a:le|la} prend ({m}).', 'Tu mets {a} en {x}, et {b} {a:le|la} prend ({m}).', 'Tu places {a} en {x}, où {b} {a:le|la} prend ({m}).'],
    ['{m} prend {a} : [{v} {u} contre {w}].', '{m} prend {a}, et [{v} {u} contre {w}].', 'Avec {m}, {a} est {a:pris|prise} : [{v} {u} contre {w}].'],
];

/** She asks, then answers; and she does not ask every time. */
const VERA: readonly Line[] = [
    ['Il reprend. Que vise {a} ? {B}, [encore].', 'Il reprend. Qui attaque {b} ? {A}, [toujours].', 'Il reprend. {B} est-{b:il|elle} {b:sauvé|sauvée} ? [Non] : {a} l’attaque encore.'],
    ['{A} doit fuir quand même. L’échange a-t-il réglé le problème ? [Non].', 'Qu’a réglé l’échange ? [Rien] : {a} doit encore fuir.', 'Et {a} ? L’échange n’a [rien réglé] : {a:il|elle} doit fuir quand même.'],
    ['{m} met {a} à l’abri, et cloue {b} sur {c}. Un coup, deux buts.', 'Que fait {m} ? Deux choses : {a} est à l’abri, et {b} est {b:cloué|clouée} sur {c}.', 'Un coup, deux buts : {m} met {a} à l’abri, et cloue {b} sur {c}.'],
    ['{A} reprend.', 'Qui reprend ? {A}.', 'Et {a} reprend.'],
    ['Tu reprends ({m}) ? Il reprend aussi ({n}) : [tu perds {a} contre {u}].', 'Et si tu reprends ({m}) ? Il reprend ({n}) : [tu perds {a} contre {u}].', 'Reprendre ({m}) ? Il reprend aussi ({n}) : [tu perds {a} contre {u}].'],
    ['{m} échange {g}, et {a} reste à l’abri.', 'Que fait {m} ? {G} s’échangent, et {a} reste à l’abri.', 'Et {a} ? {a:Il|Elle} reste à l’abri : {m} échange {g}.'],
    ['{m} attaque {d} [en même temps].', 'Que vise {m} ? {D}, [en même temps].', 'Combien de cibles pour {m} ? [Deux] : {d}.'],
    ['Tu joues {m} ? {n} prend {a} avec [échec] : [{u} de moins].', 'Et si tu joues {m} ? {n} prend {a} avec [échec] : [{u} de moins].', '{m} suffit-il ? Non : {n} prend {a} avec [échec], [{u} de moins].'],
    ['{m} défend {a}, et la fourchette ne marche plus.', 'Que change {m} ? {A} est {a:défendu|défendue}, et la fourchette ne marche plus.', 'La fourchette marche-t-elle encore ? Non : {m} défend {a}.'],
    ['{m} attaquait {a}.', 'Que visait {m} ? {A}.', 'Il y avait {m}. Sa cible ? {A}.'],
    ['{m} attaque {a}.', 'Que vise {m} ? {A}.', 'Regarde {m}. Sa cible ? {A}.'],
    ['{A} s’en allait ({m}), et {n} l’attaquait, avec {b} [juste derrière].', '{A} s’en allait ({m}) ? {n} l’attaquait, avec {b} [juste derrière].', 'Après {m}, {n} attaquait {a}. Et [juste derrière] ? {B}.'],
    ['{A} s’en va ({m}), et {n} l’attaque, avec {b} [juste derrière].', '{A} s’en va ({m}) ? {n} l’attaque, avec {b} [juste derrière].', 'Après {m}, {n} attaque {a}. Et [juste derrière] ? {B}.'],
    ['[Tu gagnais {u} contre {w}].', 'Que gagnais-tu ? [{U} contre {w}].', 'Le compte ? [Tu gagnais {u} contre {w}].'],
    ['[Tu gagnes {u} contre {w}].', 'Que gagnes-tu ? [{U} contre {w}].', 'Le compte ? [Tu gagnes {u} contre {w}].'],
    ['{m}. Où peut fuir {a} ? [Nulle part] : {p} propres pions l’enferment.', '{m}. {A} a-t-il une case pour fuir ? [Aucune] : {p} propres pions l’enferment.', '{m}. Qui enferme {a} ? [{P} propres pions] : il ne peut pas fuir.'],
    ['C’est le [mat du couloir].', 'Son nom ? Le [mat du couloir].', 'Quel est ce mat ? Le [mat du couloir].'],
    ['Après {m}, {n} ? {o} [prend] {a} : le [mat est paré].', 'Que change {m} ? Sur {n}, {o} [prend] {a} : le [mat est paré].', 'Après {m}, et s’il joue {n} ? {o} [prend] {a} : le [mat est paré].'],
    ['Où peut aller {a} ? [Nulle part] : {b} garde {s}.', 'Combien de cases pour {a} ? [Aucune] : {b} garde {s}.', 'Qui garde {s} ? {B}. {A} ne peut aller [nulle part].'],
    ['Est-il en échec ? Non : c’est [pat], partie nulle.', 'Y a-t-il échec ? Non : c’est [pat], partie nulle.', 'Mat ? Non, il n’est pas en échec : c’est [pat], partie nulle.'],
    ['{m}. Peut-il prendre {b} ? Non : {c} {b:le|la} protège.', '{m}. Qui protège {b} ? {C} : il ne peut pas {b:le|la} prendre.', '{m}. Et s’il prend {b} ? Impossible : {c} {b:le|la} protège.'],
    ['C’est [mat].', 'Et c’est [mat].', 'Donc c’est [mat].'],
    ['Regarde {b}. Qui l’[attaquait] ? {A}.', 'Que [visait] {a} ? {B}.', '{B} était-{b:il|elle} [{b:attaqué|attaquée}] ? Oui, par {a}.'],
    ['{A} prenait {b}.', 'Qui prenait {b} ? {A}.', 'Et {a} prenait {b}.'],
    ['Et s’il reprenait ({m}) ? [Tu gagnais {u} contre {w}].', 'Pouvait-il reprendre ? Oui ({m}), mais [tu gagnais {u} contre {w}].', 'Il reprenait ({m}) ? Le compte restait bon : [{u} contre {w}].'],
    ['{m} prend {a} : [{u} de plus].', 'Que prend {m} ? {A} : [{u} de plus].', 'Avec {m}, tu prends {a} : [{u} de plus].'],
    ['{A} reprend : [tu perds {b} contre {u}].', 'Qui reprend ? {A} : [tu perds {b} contre {u}].', '{A} reprend. Le compte ? [Tu perds {b} contre {u}].'],
    ['{m} prépare {n}.', 'Que prépare {m} ? {n}.', 'Pourquoi {m} ? Pour jouer {n} ensuite.'],
    ['Plus simple ? {m}, qui sort {a}. Presque aussi bon.', 'Un coup plus simple ? {m}, qui sort {a}. Presque aussi bon.', 'Et pour faire simple ? {m} sort {a}, et c’est presque aussi bon.'],
    ['{A} prend {b}. {C} n’a plus [aucun défenseur].', '{A} prend {b}. Qui défend encore {c} ? [Personne].', 'Que prend {a} ? {B}, et {c} n’a plus [aucun défenseur].'],
    ['Tu reprends ({m}) ? {n} prend {a} : [{u} de moins].', 'Et si tu reprends ({m}) ? {n} prend {a} : [{u} de moins].', 'Reprendre ({m}) suffit-il ? Non : {n} prend {a}, [{u} de moins].'],
    ['{m} met {a} à l’abri.', 'Comment sauver {a} ? {m} {a:le|la} met à l’abri.', 'Avec {m}, {a} est à l’abri.'],
    ['Que faisait {a} ? {a:Il|Elle} fuyait : [un {t} de gagné pour toi].', 'Que devait faire {a} ? Fuir : [un {t} de gagné pour toi].', '{A} devait fuir. Qui gagnait un {t} ? [Toi].'],
    ['Peut-il l’ignorer ? [Non] : [un {t} de gagné pour toi].', 'Doit-il répondre ? [Oui], tout de suite : [un {t} de gagné pour toi].', 'A-t-il le temps d’autre chose ? [Non] : [un {t} de gagné pour toi].'],
    // What comes back most, from one game to the next.
    ['Regarde {b}. Qui l’[attaque] ? {A}.', 'Que [vise] {a} ? {B}.', '{B} est-{b:il|elle} [{b:attaqué|attaquée}] ? Oui, par {a}.'],
    ['Tu l’as [vu], et joué.', 'C’est ce que tu as [joué].', 'Tu l’as [trouvé].'],
    ['Que répondre ? {m}.', 'La meilleure réponse ? {m}.', 'Comment répondre ? Par {m}.'],
    ['{m} était un peu plus précis, mais ton coup était presque aussi bon.', 'Un coup plus précis ? {m}, mais le tien était presque aussi bon.', 'Et {m} ? Un peu plus précis, mais ton coup était presque aussi bon.'],
    ['Ton coup était presque aussi bon.', 'Et ton coup ? Presque aussi bon.', 'Ton coup le valait presque.'],
    ['Que veut-il ? Prendre {a} ({m}).', 'Quelle est sa menace ? Prendre {a} ({m}).', 'Que vise-t-il ? {A}, qu’il menace de prendre ({m}).'],
    ['Que veut-il ? [Prendre] {a} ({m}).', 'Quelle est sa menace ? [Prendre] {a} ({m}).', 'Que vise-t-il ? {A}, qu’il menace de [prendre] ({m}).'],
    ['Tu menaces de prendre {a} ({m}).', 'Ta menace ? Prendre {a} ({m}).', 'Que menaces-tu ? De prendre {a} ({m}).'],
    ['Quelle est ta menace ? [Prendre] {a} ({m}).', 'Ta menace ? [Prendre] {a} ({m}).', 'Que menaces-tu ? De [prendre] {a} ({m}).'],
    ['Il pare ta menace ({m}).', 'Et ta menace ({m}) ? Il la pare.', 'Ta menace est parée ({m}).'],
    ['Tu pares sa menace ({m}).', 'Et sa menace ({m}) ? Tu la pares.', 'Sa menace est parée ({m}).'],
    ['{m} prend {a}, que rien ne défend : [{u} de plus].', 'Qui défend {a} ? Personne : {m} {a:le|la} prend, [{u} de plus].', 'Que prend {m} ? {A}, que rien ne défend : [{u} de plus].'],
    ['{m} donne [échec].', 'Que donne {m} ? [Échec].', '{m}, et c’est [échec].'],
    ['Qui défend {a} ? [Personne].', '{A} est-{a:il|elle} {a:défendu|défendue} ? [Non].', 'Un défenseur pour {a} ? [Aucun].'],
    ['{A} se met [à l’abri].', 'Où va {a} ? [À l’abri].', 'Voilà {a} [à l’abri].'],
    ['{A} reprend : un [simple échange].', 'Qui reprend ? {A} : un [simple échange].', '{A} reprend, et c’est un [simple échange].'],
    ['{A} prend {b}.', 'Que prend {a} ? {B}.', 'Et {a} prend {b}.'],
    ['{A} reprend {b}.', 'Que reprend {a} ? {B}.', 'Et {a} reprend {b}.'],
    ['{m} sort {a}, et contrôle {s}.', 'Pourquoi {m} ? Pour sortir {a} et contrôler {s}.', 'Que contrôle {a}, après {m} ? {s}.'],
    ['{A} [prend] {b}, qui n’était pas {b:défendu|défendue} : {v} {u}.', 'Qui défendait {b} ? Personne : {a} {b:le|la} [prend], et {v} {u}.', 'Que [prend] {a} ? {B}, que rien ne défendait : {v} {u}.'],
    ['{A} [prend] {b}, qui n’était pas {b:défendu|défendue}.', 'Qui défendait {b} ? Personne : {a} {b:le|la} [prend].', 'Que [prend] {a} ? {B}, que rien ne défendait.'],
    ['{A} [prend] {b} : {v} {u}.', 'Que [prend] {a} ? {B} : {v} {u}.', '{A} [prend] {b}, et {v} {u}.'],
    ['{A} [prend] {b} : {v} {u} contre {w}.', 'Que [prend] {a} ? {B} : {v} {u} contre {w}.', '{A} [prend] {b}, et {v} {u} contre {w}.'],
    ['{A} [prend] {b} en échange.', 'Et en échange ? {A} [prend] {b}.', 'En échange, {a} [prend] {b}.'],
    ['{m} [contrôle] {x}, au centre.', 'Que [contrôle] {m} ? {x}, au centre.', 'Au centre, {m} [contrôle] {x}.'],
    ['{m} active {a}.', 'Pourquoi {m} ? Pour activer {a}.', 'Avec {m}, {a} se met au travail.'],
    ['{m} reprend : un [simple échange].', '{m} reprend, et c’est un [simple échange].', 'Et {m} reprend : un [simple échange].'],
    ['{m} défend {a}.', 'Comment défendre {a} ? Par {m}.', 'Que défend {m} ? {A}.'],
    ['{m} [défend] {a}.', 'Comment [défendre] {a} ? Par {m}.', 'Que [défend] {m} ? {A}.'],
    ['{m} met {a} [à l’abri].', 'Comment sauver {a} ? {m} {a:le|la} met [à l’abri].', 'Avec {m}, {a} est [à l’abri].'],
    ['{A} prend {b}, et il ne peut pas reprendre : [{u} de plus].', '{A} prend {b}. Peut-il reprendre ? Non : [{u} de plus].', 'Que prend {a} ? {B}, et il ne peut pas reprendre : [{u} de plus].'],
    ['{A} prend {b}, et tu ne peux pas reprendre : [{u} de moins].', '{A} prend {b}. Peux-tu reprendre ? Non : [{u} de moins].', 'Que prend {a} ? {B}, et tu ne peux pas reprendre : [{u} de moins].'],
    ['Il ne fait rien ? {A} prend {b}, et il ne peut pas reprendre : [{u} de plus].', 'Et s’il ne fait rien ? {A} prend {b}, et il ne peut pas reprendre : [{u} de plus].', 'Il laisse faire ? {A} prend {b}, et il ne peut pas reprendre : [{u} de plus].'],
    ['Tu ne fais rien ? {A} prend {b}, et tu ne peux pas reprendre : [{u} de moins].', 'Et si tu ne fais rien ? {A} prend {b}, et tu ne peux pas reprendre : [{u} de moins].', 'Tu laisses faire ? {A} prend {b}, et tu ne peux pas reprendre : [{u} de moins].'],
    ['Il ne fait rien ? {A} prend {b}.', 'Et s’il ne fait rien ? {A} prend {b}.', 'Il laisse faire ? {A} prend {b}.'],
    ['Tu ne fais rien ? {A} prend {b}.', 'Et si tu ne fais rien ? {A} prend {b}.', 'Tu laisses faire ? {A} prend {b}.'],
    ['{m} occupe le centre.', 'Où joue {m} ? Au centre.', 'Pourquoi {m} ? Pour occuper le centre.'],
    ['{A} devient un [pion passé] : plus aucun pion ne peut l’arrêter.', 'Quel pion peut arrêter {a} ? Plus aucun : c’est un [pion passé].', 'Plus aucun pion ne peut arrêter {a} : c’est un [pion passé].'],
    ['{A} s’écarte ({m}).', 'Que fait {a} ? {a:Il|Elle} s’écarte ({m}).', '{A} s’en va ({m}).'],
    ['{m} [pare] l’échec.', 'Comment [parer] l’échec ? Par {m}.', 'Avec {m}, l’échec est [paré].'],
    ['Tu menaces de prendre {a}, qui n’est pas {a:défendu|défendue} ({m}).', 'Qui défend {a} ? Personne : tu menaces de {a:le|la} prendre ({m}).', 'Ta menace ? Prendre {a}, que rien ne défend ({m}).'],
    ['Que veut-il ? Prendre {a}, que rien ne défend ({m}).', 'Qui défend {a} ? Personne, et il menace de {a:le|la} prendre ({m}).', 'Sa menace ? Prendre {a}, que rien ne défend ({m}).'],
    ['{A} [occupe le centre].', 'Où va {a} ? [Au centre].', 'Voilà {a} [au centre].'],
    ['Il vient de prendre {a} en [{x}]. Qui peut reprendre ?', 'Il a pris {a} en [{x}]. Qui peut reprendre ?', 'En [{x}], il vient de prendre {a}. Qui peut reprendre ?'],
    ['Tu viens de prendre {a} en [{x}]. Qui peut reprendre ?', 'Tu as pris {a} en [{x}]. Qui peut reprendre ?', 'En [{x}], tu viens de prendre {a}. Qui peut reprendre ?'],
    ['{m}. Où peut fuir {a} ? [Nulle part] : toutes ses cases sont gardées.', '{m}. Une case pour {a} ? [Aucune] : elles sont toutes gardées.', '{m}. {A} peut-il fuir ? [Non] : toutes ses cases sont gardées.'],
    ['{A} {l} [défend].', 'Qui {l} [défend] ? {A}.', '{A} {l} [protège].'],
    ['Combien de coups pour répondre ? [Un seul].', 'En combien de coups y répondre ? [Un seul].', 'Et pour répondre aux deux ? [Un seul coup].'],
    ['{A} {l} prend : [{u} de plus].', 'Qui {l} prend ? {A} : [{u} de plus].', 'Et {a} {l} prend : [{u} de plus].'],
    ['{A} {l} prend : [{u} de moins].', 'Qui {l} prend ? {A} : [{u} de moins].', 'Et {a} {l} prend : [{u} de moins].'],
    ['{m} prend {a}, {a:attaqué|attaquée} {k} et {a:défendu|défendue} {j} : [{u} de plus].', '{m} prend {a}, {a:attaqué|attaquée} {k}, {a:défendu|défendue} {j} : [{u} de plus].', '{m} prend {a} : {a:attaqué|attaquée} {k}, {a:défendu|défendue} {j}, [{u} de plus].'],
    ['{A} prend {b}, {b:attaqué|attaquée} {k} et {b:défendu|défendue} {j}.', 'Que prend {a} ? {B}, {b:attaqué|attaquée} {k} et {b:défendu|défendue} {j}.', 'Compte : {b} est {b:attaqué|attaquée} {k}, {b:défendu|défendue} {j}. {A} {b:le|la} prend.'],
    ['{A} prend {b} : un [simple échange].', 'Que prend {a} ? {B} : un [simple échange].', '{A} prend {b}, et c’est un [simple échange].'],
    ['{A} [entre en jeu] et contrôle {s}, {y} du centre.', '{A} [entre en jeu]. Que contrôle-t-{a:il|elle} ? {s}, {y} du centre.', '{A} [entre en jeu] : {a:il|elle} contrôle {s}, {y} du centre.'],
    ['{m} met [la pression] sur {a}.', 'Sur quoi [appuie] {m} ? Sur {a}.', 'Avec {m}, {a} est [sous pression].'],
    ['{m} attaque {a} : [un {t} de gagné].', 'Que vise {m} ? {A} : [un {t} de gagné].', 'Avec {m}, {a} est {a:attaqué|attaquée} : [un {t} de gagné].'],
    ['{m} prend {a} avec [échec].', 'Que prend {m} ? {A}, et avec [échec].', '{m} prend {a}, et c’est [échec].'],
    ['{A} [cloue] {b} sur {c}.', 'Que [cloue] {a} ? {B}, sur {c}.', 'Qui [cloue] {b} sur {c} ? {A}.'],
    ['{A} [cloue] {b} sur {c} : {b:il|elle} ne peut plus bouger.', 'Que [cloue] {a} ? {B}, sur {c} : {b:il|elle} ne peut plus bouger.', '{A} [cloue] {b} sur {c}. Peut-{b:il|elle} bouger ? Plus maintenant.'],
    ['{m} cloue {a} sur {b}.', 'Que cloue {m} ? {A}, sur {b}.', 'Avec {m}, {a} est {a:cloué|clouée} sur {b}.'],
    ['Tu reprends ({m}) : [tu perds {a} contre {u}].', 'Tu reprends ({m}). Le compte ? [Tu perds {a} contre {u}].', 'Et tu reprends ({m}) : [tu perds {a} contre {u}].'],
    ['Il reprend ({m}) : [tu gagnes {u} contre {w}].', 'Il reprend ({m}). Que gagnes-tu ? [{U} contre {w}].', 'Il reprend ({m}). Le compte ? [Tu gagnes {u} contre {w}].'],
    ['Tu reprends ({m}) : un [simple échange].', 'Tu reprends ({m}), et c’est un [simple échange].', 'Et tu reprends ({m}) : un [simple échange].'],
    ['Il reprend ({m}) : un [simple échange].', 'Il reprend ({m}), et c’est un [simple échange].', 'Et il reprend ({m}) : un [simple échange].'],
    ['{m} prend {a}, qui attaquait {b}.', 'Qui attaquait {b} ? {A} : {m} {a:le|la} prend.', 'Que prend {m} ? {A}, qui attaquait {b}.'],
    ['{m} échange {g}.', 'Avec {m}, {g} s’échangent.', '{m}, et {g} s’échangent.'],
    ['{m} propose l’échange des {h}.', 'Que propose {m} ? L’échange des {h}.', '{m} offre d’échanger les {h}.'],
    ['{m} pousse {a} passé.', 'Pourquoi {m} ? Pour pousser {a} passé.', '{m} fait avancer {a} passé.'],
    ['{m} [ouvre la route] à {a}.', 'À qui {m} [ouvre-t-il la route] ? À {a}.', '{m} [dégage la route] de {a}.'],
    ['{m} barre la route à {a}.', 'Comment barrer la route à {a} ? Par {m}.', 'Avec {m}, la route de {a} est barrée.'],
    ['{m} sort {a}.', 'Pourquoi {m} ? Pour sortir {a}.', 'Avec {m}, {a} entre en jeu.'],
    ['{m} sort {a}, et attaque {b}.', 'Pourquoi {m} ? Pour sortir {a}, et attaquer {b}.', '{m} sort {a} en attaquant {b}.'],
    ['{m} lève le clouage de {a}.', '{A} est-{a:il|elle} encore {a:cloué|clouée} ? Non : {m} lève le clouage.', 'Avec {m}, {a} n’est plus {a:cloué|clouée}.'],
    ['Tu menaces {m}.', 'Ta menace ? {m}.', 'Que menaces-tu ? {m}.'],
    ['Que veut-il ? {m}.', 'Sa menace ? {m}.', 'Que menace-t-il ? {m}.'],
    ['{m} occupe le centre, et attaque {a}.', 'Pourquoi {m} ? Pour occuper le centre, et attaquer {a}.', '{m} s’installe au centre, et attaque {a}.'],
    ['Rien de grave.', 'Est-ce grave ? Non.', 'Ce n’est pas grave.'],
    ['{A} a-t-il un abri ? [Plus aucun].', 'Qu’est-ce qui abrite {a} ? [Plus rien].', '{A} est [à découvert].'],
    ['{A} donne [échec].', 'Qui donne [échec] ? {A}.', 'C’est [échec], par {a}.'],
    ['[Un seul coup] possible : {m}.', 'Combien de coups possibles ? [Un seul] : {m}.', 'Y a-t-il le choix ? [Non] : {m}, et rien d’autre.'],
    ['Le roi [se met à l’abri] et la tour entre en jeu.', 'Que fait le roque ? Le roi [se met à l’abri], et la tour entre en jeu.', 'Deux choses en un coup : le roi [se met à l’abri], la tour entre en jeu.'],
    ['{m} menace {n}, une [fourchette] sur {a} et {b}.', 'Que menace {m} ? {n}, une [fourchette] sur {a} et {b}.', 'L’idée de {m} ? {n}, une [fourchette] sur {a} et {b}.'],
    ['{m} prend {a} et menace [mat] ({n}).', '{m} prend {a}. Et la menace ? [Mat] ({n}).', 'Que prend {m} ? {A}, et le [mat] menace ({n}).'],
    ['{m} menace [mat] ({n}).', 'Que menace {m} ? [Mat] ({n}).', 'L’idée de {m} ? Le [mat] ({n}).'],
    ['{m} met {a} sur une [colonne ouverte].', 'Où va {a}, avec {m} ? Sur une [colonne ouverte].', 'Avec {m}, {a} se place sur une [colonne ouverte].'],
    ['[Tu gagnes {u}].', 'Que gagnes-tu ? [{U}].', 'Le compte ? [Tu gagnes {u}].'],
    ['{m} met {a} à l’abri avec échec.', 'Où va {a}, avec {m} ? À l’abri, et c’est échec.', 'Avec {m}, {a} est à l’abri, et c’est échec.'],
    ['Après {m}, {n} ? {o} [prend] {a}.', 'Et après {m}, si {n} ? {o} [prend] {a}.', 'Après {m}, que donne {n} ? {o} [prend] {a}.'],
    ['Et maintenant, {m} ? {n} [prend] {a}.', 'Et {m}, maintenant ? {n} [prend] {a}.', 'Que donne {m}, maintenant ? {n} [prend] {a}.'],
    // On mistakes.
    ['Qui défendait {a} ? [Personne].', '{A} était-{a:il|elle} {a:défendu|défendue} ? [Non].', 'Un défenseur pour {a} ? [Aucun].'],
    ['{m} était plus précis, mais l’avantage ne se voit que bien plus loin.', '{m} était plus précis, mais cela ne se voit que bien plus loin.', 'Plus précis ? {m}, mais l’avantage ne se voit que bien plus loin.'],
    ['Que fait {a} ? {a:Il|Elle} fuit : [un coup de perdu pour toi].', 'Que doit faire {a} ? Fuir : [un coup de perdu pour toi].', '{A} doit fuir : [un coup de perdu pour toi].'],
    ['Tu ne fais rien ? {m} attaque {d} [en même temps].', 'Et si tu ne fais rien ? {m} attaque {d} [en même temps].', 'Tu laisses faire ? {m} attaque {d} [en même temps].'],
    ['Il ne faisait rien ? {m} attaquait {d} [en même temps].', 'Et s’il ne faisait rien ? {m} attaquait {d} [en même temps].', 'Il laissait faire ? {m} attaquait {d} [en même temps].'],
    ['Peux-tu l’ignorer ? [Non].', 'Dois-tu répondre ? [Oui].', 'As-tu le temps d’autre chose ? [Non].'],
    ['Pouvait-il l’ignorer ? [Non].', 'Devait-il répondre ? [Oui].', 'Avait-il le temps d’autre chose ? [Non].'],
    ['Que pouvais-tu prendre ? [{A}].', 'Qu’y avait-il à prendre ? [{A}].', 'Que fallait-il voir ? [{A}], à prendre.'],
    ['Difficile à voir. On passe.', 'Difficile à trouver. On passe.', 'Un coup difficile à voir. On passe.'],
    ['Tu perds {a} contre {u}.', 'Le compte ? Tu perds {a} contre {u}.', 'Que perds-tu ? {A}, contre {u}.'],
    ['[Tu perds {a} contre {u}].', 'Le compte ? [Tu perds {a} contre {u}].', 'Que perds-tu ? [{A}, contre {u}].'],
    ['Il venait de prendre {a} en [{x}]. Qui peut reprendre ?', 'Il avait pris {a} en [{x}]. Qui peut reprendre ?', 'En [{x}], il venait de prendre {a}. Qui peut reprendre ?'],
    ['Il jouait {m} ? {n} prenait {a} : [tu gagnais {u}].', 'Et s’il jouait {m} ? {n} prenait {a} : [tu gagnais {u}].', 'Sur {m}, {n} prenait {a} : [tu gagnais {u}].'],
    ['Il joue {m} ? {n} prend {a} : [{u} de plus].', 'Et s’il joue {m} ? {n} prend {a} : [{u} de plus].', 'Sur {m}, {n} prend {a} : [{u} de plus].'],
    ['{m} menace {n}.', 'Que menace {m} ? {n}.', 'L’idée de {m} ? {n}.'],
    ['{m} menaçait {n}.', 'Que menaçait {m} ? {n}.', 'L’idée de {m} ? C’était {n}.'],
    ['{A} s’écarte ({m}), et {n} prend {b}.', '{A} s’en va ({m}), et {n} prend {b}.', '{A} s’écarte ({m}). Que prend {n} ? {B}.'],
    ['Compte sur {x} : deux attaquants, [un seul défenseur].', 'Sur {x}, deux attaquants, mais [un seul défenseur].', 'Combien défendent {x} ? Deux attaquants, [un seul défenseur].'],
    ['{m} échange les dames : sans elles, plus d’attaque.', 'Avec {m}, les dames s’échangent : sans elles, plus d’attaque.', 'Pourquoi {m} ? Pour échanger les dames : sans elles, plus d’attaque.'],
    ['Et si tu reprends ({m}) ? [Tu perds {a} contre {u}].', 'Tu reprends ({m}) ? [Tu perds {a} contre {u}].', 'Peux-tu reprendre ? Oui ({m}), mais [tu perds {a} contre {u}].'],
    ['{m} reprend avec {a}.', '{m} : {a} reprend.', 'Qui reprend, avec {m} ? {A}.'],
    ['Tu poses {a} en {x}. Qui peut {a:le|la} prendre ? {B} ({m}).', 'Tu mets {a} en {x}. Qui peut {a:le|la} prendre ? {B} ({m}).', 'En {x}, qui peut prendre {a} ? {B} ({m}).'],
    ['{A} {l} prenait.', 'Qui {l} prenait ? {A}.', 'Et {a} {l} prenait.'],
    ['{A} {l} prenait : [tu gagnais {u}].', 'Qui {l} prenait ? {A} : [tu gagnais {u}].', 'Et {a} {l} prenait : [tu gagnais {u}].'],
    ['{m} met {a} à l’abri, et tu ne perds pas de temps.', 'Avec {m}, {a} est à l’abri, et tu ne perds pas de temps.', '{m} met {a} à l’abri sans perdre de temps.'],
    ['{m} met {a} à l’abri, et {b} ne risque rien.', 'Avec {m}, {a} est à l’abri, et {b} ne risque rien.', '{m} met {a} à l’abri. Et {b} ? {b:Il|Elle} ne risque rien.'],
    ['{m} prend {a}.', 'Que prend {m} ? {A}.', 'Et {m} prend {a}.'],
    ['{m} prend {a} : [{v} {u} contre {w}].', 'Que prend {m} ? {A} : [{v} {u} contre {w}].', '{m} prend {a}, et [{v} {u} contre {w}].'],
];

export const LINES: Each<readonly Line[]> = { michel: MICHEL, vera: VERA };

const PIECE = '(?:[Tt]on|[Tt]a|[Ss]on|[Ss]a|[Cc]e|[Cc]ette) (?:pion|cavalier|fou|tour|dame|roi)(?: [a-h][1-8])?';
const SLOTS: ReadonlyArray<readonly [RegExp, string]> = [
    [/^[abc]$/i, PIECE],
    [/^d$/i, `(?:${PIECE} et ${PIECE}|(?:[Tt]es|[Ss]es) (?:pions [a-h][1-8] et [a-h][1-8]|deux (?:fous|tours|cavaliers)))`],
    [/^[mno]$/, '<strong[^>]*>[^<]+</strong>'],
    [/^[uw]$/i, '(?:une?|deux|trois|la) (?:pion|cavalier|fou|tour|dame|pièce)s?(?: et (?:une?|deux|trois) (?:pion|cavalier|fou|tour|pièce)s?)?'],
    [/^x$/, '[a-h][1-8]'],
    [/^y$/, '(?:des cases|une case)'],
    [/^s$/, '[a-h][1-8](?:, [a-h][1-8])*(?: et [a-h][1-8])?'],
    [/^t$/, '(?:coup|temps)'],
    [/^p$/i, '(?:[Tt]es|[Ss]es)'],
    [/^q$/, '(?:ton|son)'],
    [/^g$/i, '[Ll]es (?:pions|cavaliers|fous|tours|dames)'],
    [/^h$/, '(?:pions|cavaliers|fous|tours|dames)'],
    [/^l$/, '(?:le|la)'],
    [/^v$/, '(?:tu gagnes|il gagne)'],
    [/^[jk]$/, '(?:une seule|deux|trois|quatre) fois'],
];
const small = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
const big = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const escape = (text: string): string => text.replace(/[.*+?^${}()|\\]/g, '\\$&');

/** A wording as a pattern that reads the sentences it makes. */
function reader(line: string): RegExp {
    const seen = new Set<string>();
    const source = line.split(/(\{[^}]+\}|[[\]])/).map((part) => {
        if (part === '[') return '<b class="tone-(?:idea|threat)">';
        if (part === ']') return '</b>';
        if (!part.startsWith('{')) return escape(part);
        const [name, forms] = part.slice(1, -1).split(':') as [string, string?];
        if (forms) {
            // The same word again agrees the same way.
            const form = `${name.toLowerCase()}_${forms.replace(/\P{L}/gu, '')}`;
            if (seen.has(form)) return `\\k<${form}>`;
            seen.add(form);
            return `(?<${form}>${forms})`;
        }
        const group = name.toLowerCase();
        if (seen.has(group)) return `\\k<${group}>`;
        seen.add(group);
        return `(?<${group}>${SLOTS.find(([slot]) => slot.test(name))![1]})`;
    }).join('');
    return new RegExp(`^${source}$`, 'u');
}

const READERS: Each<ReadonlyArray<readonly [RegExp, Line]>> = {
    michel: MICHEL.map((line) => [reader(line[0]), line] as const),
    vera: VERA.map((line) => [reader(line[0]), line] as const),
};

/** Every way to say a sentence of the coach's, his own first; that one alone when there is no other. */
export function wordings(phrase: string, coach: CoachName): readonly string[] {
    for (const [known, [, ...others]] of READERS[coach]) {
        const read = known.exec(phrase);
        if (!read) continue;
        const found = read.groups ?? {};
        const tone = /class="tone-(idea|threat)"/.exec(phrase.replace(/<strong[^>]*>/g, ''))?.[1] ?? 'idea';
        return [phrase, ...others.map((other) => other
            .replace(/\{(\w)(?::([^|}]+)\|([^}]+))?\}/g, (_, name: string, he?: string, she?: string) => {
                const text = found[name.toLowerCase()]!;
                const agreed = he && found[`${name.toLowerCase()}_${he}${she}`];
                if (agreed) return agreed;
                if (he) return /\b(?:tour|dame|pièce)s?\b/.test(text) ? she! : he;
                return text.startsWith('<') ? text : name === name.toUpperCase() ? big(text) : small(text);
            })
            .replace(/\[/g, `<b class="tone-${tone}">`).replace(/\]/g, '</b>'))
            // « Que prend son fou ? Ce fou. »: a piece just named answers nothing.
            .filter((way) => !/\? (?:<b [^>]+>)?(?:Ce|Cette) /.test(way))];
    }
    return [phrase];
}

/** A number from a text, always the same for the same text. */
function draw(text: string): number {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    return (hash ^ (hash >>> 15)) >>> 0;
}

/** The short words on a good move are drawn too (Michel.ts, Vera.ts): the same ones each time one comes back to it. */
export const drawnAt = ({ fen, uci }: { fen: string; uci: string }) => (): number => draw(`${fen} ${uci}`) / 2 ** 32;

const spoken = (phrase: string): string => phrase.replace(/<[^>]+>/g, '');

/** How a sentence starts: « Avec », « Que fait ». */
const opening = (phrase: string): string => spoken(phrase).split(/[ ,]/, 1)[0]!.toLowerCase();

/** The bubble of the two phones measured (360 and 390 px wide), in letters a line. A page has three lines. */
const WIDTHS = [26, 30];
const LINES_A_PAGE = 3;

/**
 * How many pages there are to turn, as ui/Coach.ts cuts them: one when all of it fits, else whole sentences, beat by beat. Two
 * beats in a row may share a page: those that no longer can count too. The rule at the end is left out: it is not said again
 * everywhere the mistake is, and what comes before keeps its words.
 */
function pages(groups: ReadonlyArray<readonly string[]>, width: number): number {
    const fits = (text: string): boolean => {
        let lines = 1;
        let line = 0;
        for (const word of text.split(' ')) {
            if (line && line + 1 + word.length > width) [lines, line] = [lines + 1, word.length];
            else line += (line ? 1 : 0) + word.length;
        }
        return lines <= LINES_A_PAGE;
    };
    const texts = groups.map((phrases) => spoken(phrases.filter((phrase) => !phrase.startsWith('<em>À retenir')).join(' ')));
    if (fits(texts.join(' '))) return 0;
    const apart = texts.filter((text, i) => i > 0 && !fits(`${texts[i - 1]} ${text}`)).length;
    return texts.reduce((sum, text) => {
        let page = '';
        let count = 1;
        for (const sentence of text.split(/(?<=[.?!…]) /)) {
            const longer = page ? `${page} ${sentence}` : sentence;
            if (page && !fits(longer)) count++;
            page = page && !fits(longer) ? sentence : longer;
        }
        return sum + count;
    }, apart);
}

/**
 * What the coach says of a move, each sentence in one of its wordings. The draw hangs on the position and the move alone: the
 * same mistake is told in the same words in its review, in « Mes erreurs » and when one comes back to it; the next game has its own.
 * Never at the price of one more page to turn.
 * @param groups the sentences of each beat, in the order they are read
 */
export function reworded(groups: ReadonlyArray<readonly string[]>, at: { fen: string; uci: string }, coach: CoachName): string[][] {
    const said = groups.map((phrases) => [...phrases]);
    const turned = WIDTHS.map((width) => pages(groups, width));
    let last = '';
    said.forEach((phrases, group) => phrases.forEach((phrase, i) => {
        const ways = wordings(phrase, coach);
        const first = draw(`${at.fen} ${at.uci} ${group} ${i}`) % ways.length;
        const order = ways.map((_, k) => ways[(first + k) % ways.length]!).filter((way) => {
            if (way === phrase) return true;
            phrases[i] = way;
            return WIDTHS.every((width, k) => pages(said, width) <= turned[k]!);
        });
        // Two sentences in a row do not start alike, when there is a way round it.
        phrases[i] = order.find((way) => opening(way) !== last) ?? order[0]!;
        last = opening(phrases[i]!);
    }));
    return said;
}
