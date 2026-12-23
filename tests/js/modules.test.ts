import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sturdy } from '../../assets/chess/ui/modules';

/** The modules a file brings with it, itself included. */
function graph(file: string, seen = new Set<string>()): Set<string> {
    if (seen.has(file)) return seen;
    seen.add(file);
    if (!/^assets\/.*\.(ts|js)$/.test(file)) return seen;
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const [, from] of code.matchAll(/^(?:import|export)\s+(?!type\b)(?:[^'";]*?from\s+)?'([^']+)'/gm)) {
        graph(from.startsWith('.') ? posix.join(posix.dirname(file), from) : from, seen);
    }
    return seen;
}

describe('What every page loads', () => {
    it('leaves the boards and the chess code to the pages that need them', () => {
        const eager = readdirSync('assets/controllers').map((file) => `assets/controllers/${file}`)
            .filter((file) => !/\/\*\s*stimulusFetch:\s*'lazy'\s*\*\//.test(readFileSync(file, 'utf8')));
        const loaded = new Set(['assets/app.js', ...eager].flatMap((file) => [...graph(file)]));
        expect([...loaded].filter((file) => file.startsWith('chess') || file.includes('/domain/'))).toEqual([]);
        expect(loaded.size).toBeLessThan(60);
    });
});

describe('A module that does not come', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('is asked for again', async () => {
        const load = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValue({ default: 'controller' });
        await expect(sturdy({ puzzle: load }, async () => {}).puzzle()).resolves.toEqual({ default: 'controller' });
        expect(load).toHaveBeenCalledTimes(2);
    });

    it('loads the page anew, once', async () => {
        const memory = new Map<string, string>();
        const reload = vi.fn();
        vi.stubGlobal('navigator', { onLine: true });
        vi.stubGlobal('sessionStorage', { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) });
        vi.stubGlobal('window', { location: { reload } });
        const loaders = sturdy({ puzzle: () => Promise.reject(new Error('network')) }, async () => {});
        await expect(loaders.puzzle()).rejects.toThrow('network');
        await expect(loaders.puzzle()).rejects.toThrow('network');
        expect(reload).toHaveBeenCalledTimes(1);
    });
});
