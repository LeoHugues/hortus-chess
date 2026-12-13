// Petite géométrie pour dessiner les pièces : échantillonnage de tracés (M, L, C, Q absolus) et rubans
// parallèles à un contour (ombres et reflets qui suivent la forme).
export const f = (v) => +v.toFixed(2);

function parse(d) {
    const t = d.match(/[MLCQZ]|-?\d*\.?\d+/g);
    const segs = [];
    let i = 0, cmd = '', cur = null, start = null;
    const n = () => parseFloat(t[i++]);
    while (i < t.length) {
        if (/^[MLCQZ]$/.test(t[i])) cmd = t[i++];
        if (cmd === 'M') { cur = [n(), n()]; start = cur; cmd = 'L'; continue; }
        if (cmd === 'L') { const p = [n(), n()]; segs.push(['L', cur, p]); cur = p; }
        else if (cmd === 'C') { const a = [n(), n()], b = [n(), n()], p = [n(), n()]; segs.push(['C', cur, a, b, p]); cur = p; }
        else if (cmd === 'Q') { const a = [n(), n()], p = [n(), n()]; segs.push(['Q', cur, a, p]); cur = p; }
        else if (cmd === 'Z') { if (cur[0] !== start[0] || cur[1] !== start[1]) segs.push(['L', cur, start]); cur = start; }
    }
    return segs;
}

function evalSeg(s, t) {
    const u = 1 - t;
    if (s[0] === 'L') return [0, 1].map((k) => u * s[1][k] + t * s[2][k]);
    if (s[0] === 'Q') return [0, 1].map((k) => u * u * s[1][k] + 2 * u * t * s[2][k] + t * t * s[3][k]);
    return [0, 1].map((k) => u * u * u * s[1][k] + 3 * u * u * t * s[2][k] + 3 * u * t * t * s[3][k] + t * t * t * s[4][k]);
}

/** Points régulièrement espacés le long d'un tracé ouvert. */
export function sample(d, n = 80) {
    const pts = [];
    for (const s of parse(d)) for (let k = 0; k < 60; k++) pts.push(evalSeg(s, k / 60));
    const segs = parse(d);
    const last = segs[segs.length - 1];
    pts.push(last[last.length - 1]);
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = len[len.length - 1];
    const out = [];
    let j = 0;
    for (let i = 0; i <= n; i++) {
        const target = (total * i) / n;
        while (j < len.length - 2 && len[j + 1] < target) j++;
        const r = (target - len[j]) / (len[j + 1] - len[j] || 1);
        out.push([pts[j][0] + r * (pts[j + 1][0] - pts[j][0]), pts[j][1] + r * (pts[j + 1][1] - pts[j][1])]);
    }
    return out;
}

/**
 * Ruban le long d'un guide : du décalage a(t) au décalage b(t), comptés vers la droite du sens de parcours
 * (l'intérieur d'un contour tracé dans le sens horaire). Rend un tracé fermé.
 */
export function ribbon(guide, a, b, n = 80, soften = 0) {
    const p = sample(guide, n);
    const side = (fn) => p.map((pt, i) => {
        const q0 = p[Math.max(0, i - 1)], q1 = p[Math.min(p.length - 1, i + 1)];
        const dx = q1[0] - q0[0], dy = q1[1] - q0[1], l = Math.hypot(dx, dy) || 1;
        const o = fn(i / (p.length - 1));
        return [pt[0] + (-dy / l) * o, pt[1] + (dx / l) * o];
    });
    const A = side(typeof a === 'function' ? a : () => a);
    let B = side(typeof b === 'function' ? b : () => b);
    if (soften) { // lisse le bord intérieur (moyenne glissante) : il suit la forme générale, pas chaque accident
        B = B.map((_, i) => {
            let x = 0, y = 0, w = 0;
            for (let k = -soften; k <= soften; k++) {
                const q = B[Math.min(B.length - 1, Math.max(0, i + k))], c = 1 - Math.abs(k) / (soften + 1);
                x += q[0] * c; y += q[1] * c; w += c;
            }
            return [x / w, y / w];
        });
    }
    B = B.reverse();
    return 'M' + [...A, ...B].map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + 'Z';
}

/** Profil effilé : 0 aux bouts, 1 au milieu (pointes réglables). */
export const taper = (t, p0 = 0.5, p1 = 0.5) => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), t < 0.5 ? p0 : p1);
/** Profil qui naît en pointe puis reste plein. */
export const ease = (t, k = 0.25) => Math.min(1, t / k) ** 0.6;
