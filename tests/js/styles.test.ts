import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The style sheets, as they are written. */
const STYLES = new URL('../../assets/styles/', import.meta.url);

/** The parts of a selector between what separates them, outside parentheses and brackets. */
function cut(selector: string, separator: RegExp): string[] {
    const parts = [''];
    let depth = 0;
    for (const char of selector) {
        if ('(['.includes(char)) depth++;
        if (')]'.includes(char)) depth--;
        if (!depth && separator.test(char)) parts.push('');
        else parts[parts.length - 1] += char;
    }
    return parts.map((part) => part.trim()).filter(Boolean);
}
/** What a selector says of the element it styles, once what it must not be and what it must hold are left out. */
const named = (selector: string): string => cut(selector, /[\s>+~]/).at(-1)!.replace(/:(?:not|has)\((?:[^()]|\([^()]*\))*\)/g, '');

describe('the style sheets', () => {
    // Without a name, any element could be the one: a browser then styles the whole page again each time one is added to it, a word of
    // the coach's or a piece on the board (11 ms on a computer, several times that on a phone).
    it('name the element a « :has() » rule is for', () => {
        const nameless = readdirSync(STYLES).filter((file) => file.endsWith('.css')).flatMap((file) => {
            const rules = readFileSync(new URL(file, STYLES), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{/g);
            return [...rules].flatMap(([, selectors]) => cut(selectors!, /,/).filter((it) => !it.startsWith('@') && it.includes(':has(') && !/[.#[]|^&?[a-z]/i.test(named(it))).map((it) => `${file} : ${it}`));
        });
        expect(nameless).toEqual([]);
    });
});
