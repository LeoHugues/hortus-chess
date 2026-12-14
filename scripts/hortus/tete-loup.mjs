// La tête du loup du cavalier Hortus, pour le cavalier (loup.mjs) et pour le logo (logo.mjs) : le tracé
// d'origine du loup (× 4), pivoté d'un bloc de `angle` degrés autour de l'arrière de l'oreille, avec l'encolure.
import { f } from './geo.mjs';

export function wolfHead(ANGLE = 8) {
    // Pivot de la tête : derrière l'oreille. La tête tourne d'un bloc, le museau remonte et passe devant le socle.
    const PIVOT = [50, 15];
    const R = (d) => {
        const r = (ANGLE * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
        return d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => {
            const dx = x - PIVOT[0], dy = y - PIVOT[1];
            return `${f(PIVOT[0] + dx * c - dy * s)} ${f(PIVOT[1] + dx * s + dy * c)}`;
        });
    };
    const pt = (x, y) => R(`${x} ${y}`).split(' ').map(Number);

    // Le tracé d'origine (path-loup.svg × 4), découpé.
    const JAW = 'C43.15 55.61 36.9 58.32 33.59 62.57'; // dessous de la mâchoire, depuis 46.98 56.75
    const CHIN = 'L32.36 64.15L30.28 63.73C29.14 63.5 27.83 63.09 27.37 62.82C26.92 62.54 25.66 62.3 24.57 62.27C22.62 62.22 18.95 60.98 17.54 59.88C16.85 59.35 16.85 59.28 17.38 58.22';
    const SNOUT = 'C18.28 56.4 21.26 51.46 22.74 49.32C23.5 48.22 24.53 46.49 25.03 45.48C25.84 43.84 25.89 43.43 25.55 41.63C25.2 39.8 25.25 39.44 26.1 37.84';
    const BROW = 'C27.88 34.48 30.76 30.78 34 27.68C35.1 26.64 36.08 25.15 37.18 22.84C38.05 21 39.07 18.86 39.44 18.1C39.81 17.33 40.28 16.71 40.5 16.72C42 13.5 44.58 8.09 45.04 8';
    const MANE = 'C45.49 7.92 47 9.5 47.89 10.97C48.33 11.71 49 13.65 49.37 15.29C49.89 17.53 50.15 18.21 50.46 18.05C54.28 16.12 55.86 15.73 58.2 15.24C61.24 14.61 68.86 16.09 71.96 18.13C72.74 18.65 74 19.84 74.97 20.52C76.48 21.58 76.6 21.75 75.88 21.71C73.01 21.57 65.14 23.09 65.27 23.76C65.3 23.89 65.95 24.2 66.71 24.47C70.07 25.62 74.62 29.08 77.16 32.43C79.82 35.91 82.26 41.19 82.49 43.91L82.58 45L80.67 44.04C79.62 43.51 77.95 42.8 76.95 42.45L75.14 41.83L75.48 42.6';
    const EYE = 'M33.37 44.03C33.9 43.39 34.75 40.78 34.92 39.32C34.99 38.73 34.88 38.55 34.48 38.63C33.91 38.74 31.46 40.55 30.59 41.5C30.06 42.08 29.8 44.59 30.22 45.05C30.59 45.45 32.8 44.74 33.37 44.03Z';

    // Encolure : une diagonale franche du socle au fond de la gorge (comme la référence), puis le dos jusqu'au socle.
    const [jx, jy] = pt(46.98, 56.75); // fond de la mâchoire
    const [ax, ay] = [jx + 3.2, jy - 1.6]; // fond de la gorge
    const [bx, by] = pt(75.48, 42.6); // bas de la crinière
    const NECK = `M27 81C30.4 72.6 ${f(ax - 6.4)} ${f(ay + 7.6)} ${f(ax - 0.6)} ${f(ay + 1.8)}`;
    const NOTCH = `C${f(ax + 0.4)} ${f(ay + 0.8)} ${f(ax + 0.6)} ${f(ay - 0.6)} ${f(ax - 0.4)} ${f(ay - 0.6)}C${f(ax - 1.4)} ${f(ay - 0.6)} ${f(jx + 1)} ${f(jy - 0.6)} ${f(jx)} ${f(jy)}`;
    const BACK = `C${f(bx + 4.2)} ${f(by + 7.2)} 78 61.6 77.8 69.4C77.7 73.4 77.2 77 77.1 81`;

    const HEAD = NECK + NOTCH + R(JAW + CHIN + SNOUT + BROW + MANE) + BACK + 'Z';

    return { R, pt, JAW, CHIN, SNOUT, BROW, MANE, EYE, NECK, BACK, HEAD };
}
