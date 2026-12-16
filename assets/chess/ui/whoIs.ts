import { getJson } from './http.ts';

/**
 * Who is behind a Lichess name, for the pages that learn it from Lichess in the browser: a player of Hortus
 * (their pseudo here, their avatar, their profile), or someone else (their initials, their page on Lichess).
 * Asked of the server once per name (ProfileController::byLichess), and drawn as everywhere else: the twin of
 * templates/_ui/player.html.twig.
 */
export interface Person {
    name: string;
    url: string;
    /** A page of another site: opened beside the app. */
    outside: boolean;
    /** The face, drawn by the server. */
    avatar: string;
}

const asked = new Map<string, Promise<Person | null>>();

/** Null when the server does not answer: the name Lichess gives will do. */
export function whoIs(lichessName: string): Promise<Person | null> {
    const key = lichessName.toLowerCase();
    let answer = asked.get(key);
    if (!answer) {
        answer = getJson<Person>(`/joueur-lichess/${encodeURIComponent(lichessName)}`).catch(() => {
            asked.delete(key); // asked again the next time
            return null;
        });
        asked.set(key, answer);
    }
    return answer;
}

/** The face of someone, leading to their page unless [linked] is false. */
export function face(person: Person, linked = true): HTMLElement {
    const element = linked ? link(person, 'player-face') : document.createElement('span');
    element.innerHTML = person.avatar;
    // The name beside says the same to a screen reader, and to the keyboard.
    element.setAttribute('aria-hidden', 'true');
    if (linked) element.tabIndex = -1;
    return element;
}

/** The name of someone, leading to their page. */
export function nameLink(person: Person): HTMLAnchorElement {
    const element = link(person, 'player-link');
    element.textContent = person.name;
    return element;
}

function link(person: Person, className: string): HTMLAnchorElement {
    const element = document.createElement('a');
    element.className = className;
    element.href = person.url;
    if (person.outside) {
        element.target = '_blank';
        element.rel = 'noopener';
    }
    return element;
}
