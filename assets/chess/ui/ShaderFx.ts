import type { Api } from 'chessground/api';
import type { Color } from '../domain/types.ts';

/**
 * The effects of a move drawn by the graphics card (WebGL), in one canvas laid over Chessground's board: above the
 * pieces that stand, under the one that moves (Chessground puts it at z-index 8).
 *
 * - The wake: a ribbon of warm light, smoke-like, behind the piece and at its pace. It widens behind it, its edges
 *   move with a noise that flows along it, and once the piece has landed it comes apart in wisps instead of fading
 *   all at once.
 * - A capture: as the piece that takes reaches it, the piece taken (which Chessground fades under it) bursts into
 *   dust of its own picture, from the side it is hit: each grain glows as it leaves and drifts away with the blow;
 *   a soft ring goes out from the square.
 *
 * The canvas is made at the first effect, hidden between two, and draws only while an effect lasts: nothing runs
 * when nothing moves. Without WebGL (or once its context is lost), MoveEffects draws its own effects instead.
 */

/** How the wake ends once the piece has landed, and how the piece taken comes apart. */
const WAKE_FADE_MS = 560;
/** A capture: the grains leave over this span, each lives so long, the ring goes out so fast. */
const DUST_SPAN_MS = 170;
const DUST_LIFE_MS = 640;
const RING_MS = 520;
/** The piece taken is cut into GRID × GRID grains. */
const GRID = 28;
/** At most so many moves drawn at once (a fast game, or a review run through): the oldest goes. */
const AT_MOST = 3;

const ROLE_LETTER: Record<string, string> = { king: 'K', queen: 'Q', rook: 'R', bishop: 'B', knight: 'N', pawn: 'P' };

type Point = { x: number; y: number };

interface Wake {
    kind: 'wake';
    from: Point;
    to: Point;
    size: number;
    start: number;
    duration: number;
    seed: number;
}

interface Dust {
    kind: 'dust';
    centre: Point;
    /** Where the blow comes from, as a unit vector: the grains go that way. */
    push: Point;
    size: number;
    /** When the piece is hit. */
    impact: number;
    texture: WebGLTexture;
    seed: number;
}

type Effect = Wake | Dust;

/** Chessground's pace for a move (its own easing): slow, fast, slow. */
export function easeInOutCubic(t: number): number {
    return t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1;
}

/**
 * When, in a move of `duration` ms over `squares` squares, the piece that moves touches the one it takes (their
 * pictures meet half a square or so before the end): the moment of the blow.
 */
export function contactAt(squares: number, duration: number): number {
    const reached = Math.max(0, 1 - 0.55 / Math.max(squares, 0.55));
    let t = 0;
    while (t < 1 && easeInOutCubic(t) < reached) t += 0.02;
    return Math.round(Math.min(t, 1) * duration);
}

/** How long an effect lasts, from its start, in ms. */
export function effectEnd(effect: { kind: 'wake'; start: number; duration: number } | { kind: 'dust'; impact: number }): number {
    return effect.kind === 'wake' ? effect.start + effect.duration + WAKE_FADE_MS : effect.impact + Math.max(DUST_SPAN_MS + DUST_LIFE_MS, RING_MS);
}

const HEADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

/** The order in which the grains leave: from the side hit first, with some grain to it. */
const GRAIN = `
const float GRID = ${GRID.toFixed(1)};
float ign(vec2 c) { return fract(52.9829189 * fract(dot(c, vec2(0.06711056, 0.00583715)))); }
float leaves(vec2 cell, vec2 push) {
    vec2 q = (cell + 0.5) / GRID - 0.5;
    float hit = clamp(dot(q, -push) + 0.5, 0.0, 1.0);
    return clamp(0.62 * (1.0 - hit) + 0.38 * ign(cell), 0.0, 1.0);
}
`;

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; }
    return v;
}
`;

/** A quad in CSS pixels of the board; the fragments know where they are (v_pos). */
const QUAD_VERTEX = `
attribute vec2 a_pos;
uniform vec2 u_view;
varying vec2 v_pos;
void main() {
    v_pos = a_pos;
    vec2 clip = a_pos / u_view * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

const WAKE_FRAGMENT = `${HEADER}${NOISE}
uniform vec2 u_from, u_head;
uniform float u_size, u_time, u_fade, u_seed;
varying vec2 v_pos;
void main() {
    vec2 d = u_head - u_from;
    float len = length(d);
    vec2 dir = len > 0.001 ? d / len : vec2(1.0, 0.0);
    vec2 rel = v_pos - u_from;
    float along = dot(rel, dir);
    float across = dot(rel, vec2(-dir.y, dir.x));
    float behind = (len - along) / u_size;
    if (along > len) { across = length(v_pos - u_head); behind = 0.0; }
    else if (along < 0.0) { across = length(v_pos - u_from); behind = len / u_size; }
    // The smoke flows back along the path, and spreads as it ages.
    float n = fbm(vec2(along / u_size * 2.4 - u_time * 2.6, across / u_size * 3.0 + u_seed));
    float width = u_size * (0.21 + 0.13 * behind + 0.26 * u_fade);
    float x = (abs(across) + (n - 0.5) * u_size * 0.2 * (0.35 + behind)) / width;
    float haze = exp(-x * x * 1.6) * exp(-behind * 0.85) * mix(0.45, 1.25, n);
    float core = exp(-x * x * 8.0) * exp(-behind * 2.2);
    // Once landed, it comes apart: the thin parts of the smoke go first.
    float keep = smoothstep(u_fade - 0.2, u_fade + 0.08, n * 0.85 + 0.15 * exp(-behind));
    // Landed, the piece stands under this canvas: the light leaves its square at once.
    float clear = mix(1.0, smoothstep(0.3, 0.62, length(v_pos - u_head) / u_size), clamp(u_fade * 6.0, 0.0, 1.0));
    float a = min(1.0, haze * 0.72 + core * 0.95) * keep * clear * (1.0 - u_fade * u_fade);
    vec3 colour = mix(vec3(0.965, 0.75, 0.30), vec3(1.0, 0.96, 0.86), clamp(core * 1.4, 0.0, 1.0));
    gl_FragColor = vec4(colour * a, a * 0.85);
}
`;

const DUST_VERTEX = `${GRAIN}
attribute vec2 a_cell;
uniform vec2 u_view, u_corner, u_push;
uniform float u_size, u_ms, u_span, u_life, u_dpr, u_seed;
varying vec2 v_uv;
varying float v_age;
void main() {
    float age = (u_ms - leaves(a_cell, u_push) * u_span) / u_life;
    v_uv = (a_cell + 0.5) / GRID;
    v_age = age;
    if (age < 0.0 || age > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
    float r1 = ign(a_cell + u_seed), r2 = ign(a_cell.yx + 11.3 + u_seed), r3 = ign(a_cell * 1.7 + 5.1);
    vec2 side = vec2(-u_push.y, u_push.x);
    // Out from the middle of the piece, leaning with the blow: the square is soon clear. Slowed by the air, swirling.
    vec2 q = v_uv - 0.5;
    vec2 away = length(q) > 0.03 ? normalize(q) : vec2(cos(r3 * 6.2832), sin(r3 * 6.2832));
    vec2 speed = (away * (0.55 + 0.95 * r1) + u_push * (0.35 + 0.5 * r3) + side * (r2 - 0.5) * 0.45) * u_size;
    float travelled = (1.0 - exp(-3.2 * age)) / 3.2 * 3.0;
    vec2 swirl = side * sin(age * 6.0 + r3 * 6.2832) * 0.1 * u_size * age;
    vec2 p = u_corner + v_uv * u_size + speed * travelled + swirl;
    vec2 clip = p / u_view * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
    gl_PointSize = max(1.0, u_size / GRID * u_dpr * (2.2 - 1.6 * age) * (0.7 + 0.6 * r2));
}
`;

const DUST_FRAGMENT = `${HEADER}
uniform sampler2D u_tex;
varying vec2 v_uv;
varying float v_age;
void main() {
    vec4 c = texture2D(u_tex, v_uv);
    if (c.a < 0.35) discard;
    float round = smoothstep(0.5, 0.25, length(gl_PointCoord - 0.5));
    // Light more than matter: the piece's own colour, warmed to gold, and hotter as it leaves.
    float heat = smoothstep(0.45, 0.0, v_age);
    vec3 rgb = mix(c.rgb / c.a, mix(vec3(1.0, 0.84, 0.5), vec3(1.0, 0.95, 0.82), heat), 0.55 + 0.35 * heat);
    float a = round * (1.0 - v_age) * (1.0 - v_age) * c.a * 0.78;
    gl_FragColor = vec4(rgb * a, a);
}
`;

const RING_FRAGMENT = `${HEADER}${NOISE}
uniform vec2 u_centre;
uniform float u_size, u_q, u_seed;
varying vec2 v_pos;
void main() {
    vec2 d = (v_pos - u_centre) / u_size;
    float r = length(d);
    float grow = 1.0 - pow(1.0 - u_q, 3.0);
    float radius = 0.22 + 0.95 * grow + (noise(d / max(r, 0.001) * 1.7 + u_seed + u_q * 2.0) - 0.5) * 0.1;
    float thick = 0.045 + 0.11 * u_q;
    float ring = exp(-pow((r - radius) / thick, 2.0));
    float light = exp(-r * r * 6.0) * (1.0 - u_q) * 0.45;
    float a = (ring * 0.55 + light) * pow(1.0 - u_q, 1.7);
    vec3 colour = mix(vec3(0.965, 0.77, 0.33), vec3(1.0, 0.95, 0.83), ring);
    gl_FragColor = vec4(colour * a, a);
}
`;

interface Program {
    program: WebGLProgram;
    attribute: number;
    uniforms: Map<string, WebGLUniformLocation | null>;
}

export class ShaderFx {
    private readonly canvas: HTMLCanvasElement;
    private readonly gl: WebGLRenderingContext;
    private readonly wake: Program;
    private readonly dust: Program;
    private readonly ring: Program;
    private readonly quads: WebGLBuffer;
    private readonly cells: WebGLBuffer;
    private readonly images = new Map<string, HTMLImageElement>();
    private readonly textures = new Map<string, WebGLTexture>();
    private effects: Effect[] = [];
    private frame = 0;
    private lost = false;
    private view = { width: 0, height: 0, dpr: 1 };

    /** Null when the phone cannot draw with WebGL: MoveEffects keeps its own effects then. */
    static create(ground: Api): ShaderFx | null {
        try {
            const canvas = document.createElement('canvas');
            const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
            return gl ? new ShaderFx(ground, canvas, gl) : null;
        } catch (error) {
            console.warn(error);
            return null;
        }
    }

    private constructor(private readonly ground: Api, canvas: HTMLCanvasElement, gl: WebGLRenderingContext) {
        this.canvas = canvas;
        this.gl = gl;
        canvas.className = 'fx-gl';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.hidden = true;
        canvas.addEventListener('webglcontextlost', (event) => {
            event.preventDefault();
            this.lost = true;
            this.stop();
        });

        this.wake = this.link(QUAD_VERTEX, WAKE_FRAGMENT, 'a_pos');
        this.dust = this.link(DUST_VERTEX, DUST_FRAGMENT, 'a_cell');
        this.ring = this.link(QUAD_VERTEX, RING_FRAGMENT, 'a_pos');
        this.quads = gl.createBuffer()!;
        this.cells = gl.createBuffer()!;
        const cells = new Float32Array(GRID * GRID * 2);
        for (let i = 0; i < GRID * GRID; i++) {
            cells[i * 2] = i % GRID;
            cells[i * 2 + 1] = Math.floor(i / GRID);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, this.cells);
        gl.bufferData(gl.ARRAY_BUFFER, cells, gl.STATIC_DRAW);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

        // The pieces' pictures, read ahead: a capture must not wait for one.
        for (const color of ['white', 'black'] as const) {
            for (const role of Object.keys(ROLE_LETTER)) this.image(role, color);
        }
    }

    /** Whether it still draws (its context may be lost: the phone took the graphics card back). */
    get alive(): boolean {
        return !this.lost && !this.gl.isContextLost();
    }

    /** The wake of a piece going from one centre to another (CSS pixels of the board), over Chessground's move. */
    addWake(from: Point, to: Point, size: number, duration: number): void {
        this.push({ kind: 'wake', from, to, size, start: performance.now(), duration, seed: Math.random() * 40 });
    }

    /**
     * The piece taken bursts into dust when it is hit (`impact` ms from now), thrown away from `by`, where the piece
     * that takes comes from. False when its picture is not ready yet: MoveEffects draws that one itself.
     */
    addDust(centre: Point, by: Point, role: string, color: Color, size: number, impact: number): boolean {
        this.place();
        const texture = this.texture(role, color, size);
        if (!texture) return false;
        const dx = centre.x - by.x;
        const dy = centre.y - by.y;
        const length = Math.hypot(dx, dy);
        const push = length > 0.5 ? { x: dx / length, y: dy / length } : { x: 0, y: -1 };
        this.push({ kind: 'dust', centre, push, size, impact: performance.now() + impact, texture, seed: Math.random() * 20 });
        return true;
    }

    clear(): void {
        this.effects = [];
        this.stop();
    }

    /** The board goes (another page): the graphics card gets its context back at once, not when memory is swept. */
    destroy(): void {
        this.clear();
        this.canvas.remove();
        this.gl.getExtension('WEBGL_lose_context')?.loseContext();
        this.lost = true;
    }

    private push(effect: Effect): void {
        if (!this.alive) return;
        this.place();
        this.effects.push(effect);
        if (this.effects.length > AT_MOST) this.effects.shift();
        this.canvas.hidden = false;
        if (!this.frame) this.frame = requestAnimationFrame(this.draw);
    }

    /** In Chessground's board (which it may have drawn again), at the board's size. */
    private place(): void {
        const board = this.ground.state.dom.elements.board;
        if (this.canvas.parentElement !== board) board.append(this.canvas);
        const { width, height } = this.ground.state.dom.bounds();
        // Soft light and fine dust: a lighter canvas than the screen's pixels loses nothing, and spares the phone.
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        if (width === this.view.width && height === this.view.height && dpr === this.view.dpr) return;
        this.view = { width, height, dpr };
        this.canvas.width = Math.round(width * dpr);
        this.canvas.height = Math.round(height * dpr);
    }

    private readonly draw = (): void => {
        this.frame = 0;
        const clock = performance.now();
        this.effects = this.effects.filter((effect) => clock < effectEnd(effect));
        const gl = this.gl;
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!this.effects.length || !this.alive) {
            this.stop();
            return;
        }
        for (const effect of this.effects) {
            if (effect.kind === 'wake') this.drawWake(effect, clock);
            else this.drawDust(effect, clock);
        }
        this.frame = requestAnimationFrame(this.draw);
    };

    private stop(): void {
        if (this.frame) cancelAnimationFrame(this.frame);
        this.frame = 0;
        this.canvas.hidden = true;
    }

    private drawWake(wake: Wake, clock: number): void {
        const moving = Math.min(1, Math.max(0, (clock - wake.start) / wake.duration));
        const fade = Math.min(1, Math.max(0, (clock - wake.start - wake.duration) / WAKE_FADE_MS));
        const head = easeInOutCubic(moving);
        const headPoint = { x: wake.from.x + (wake.to.x - wake.from.x) * head, y: wake.from.y + (wake.to.y - wake.from.y) * head };
        const margin = wake.size * 0.95;
        this.use(this.wake);
        this.quad(Math.min(wake.from.x, headPoint.x) - margin, Math.min(wake.from.y, headPoint.y) - margin, Math.max(wake.from.x, headPoint.x) + margin, Math.max(wake.from.y, headPoint.y) + margin, this.wake);
        this.set(this.wake, 'u_from', wake.from.x, wake.from.y);
        this.set(this.wake, 'u_head', headPoint.x, headPoint.y);
        this.set(this.wake, 'u_size', wake.size);
        this.set(this.wake, 'u_time', (clock - wake.start) / 1000 + wake.seed);
        this.set(this.wake, 'u_fade', fade);
        this.set(this.wake, 'u_seed', wake.seed);
        this.gl.drawArrays(this.gl.TRIANGLES, 0, 6);
    }

    private drawDust(dust: Dust, clock: number): void {
        const gl = this.gl;
        const since = clock - dust.impact;
        const { centre, size } = dust;
        const corner = { x: centre.x - size / 2, y: centre.y - size / 2 };
        if (since < 0) return;

        // The ring, under the dust.
        if (since < RING_MS) {
            const reach = size * 1.5;
            this.use(this.ring);
            this.quad(centre.x - reach, centre.y - reach, centre.x + reach, centre.y + reach, this.ring);
            this.set(this.ring, 'u_centre', centre.x, centre.y);
            this.set(this.ring, 'u_size', size);
            this.set(this.ring, 'u_q', since / RING_MS);
            this.set(this.ring, 'u_seed', dust.seed);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        // The grains gone, flying.
        if (since < DUST_SPAN_MS + DUST_LIFE_MS) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, dust.texture);
            this.use(this.dust);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.cells);
            gl.enableVertexAttribArray(this.dust.attribute);
            gl.vertexAttribPointer(this.dust.attribute, 2, gl.FLOAT, false, 0, 0);
            this.set(this.dust, 'u_view', this.view.width, this.view.height);
            this.set(this.dust, 'u_corner', corner.x, corner.y);
            this.set(this.dust, 'u_push', dust.push.x, dust.push.y);
            this.set(this.dust, 'u_size', size);
            this.set(this.dust, 'u_ms', since);
            this.set(this.dust, 'u_span', DUST_SPAN_MS);
            this.set(this.dust, 'u_life', DUST_LIFE_MS);
            this.set(this.dust, 'u_dpr', this.view.dpr);
            this.set(this.dust, 'u_seed', dust.seed);
            this.setInt(this.dust, 'u_tex', 0);
            gl.drawArrays(gl.POINTS, 0, GRID * GRID);
        }
    }

    // —— WebGL plumbing ——

    private link(vertex: string, fragment: string, attribute: string): Program {
        const gl = this.gl;
        const program = gl.createProgram()!;
        for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
            const shader = gl.createShader(type)!;
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
                throw new Error(`ShaderFx: ${gl.getShaderInfoLog(shader) ?? 'shader'}`);
            }
            gl.attachShader(program, shader);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
            throw new Error(`ShaderFx: ${gl.getProgramInfoLog(program) ?? 'program'}`);
        }
        return { program, attribute: gl.getAttribLocation(program, attribute), uniforms: new Map() };
    }

    private use(program: Program): void {
        this.gl.useProgram(program.program);
    }

    private uniform(program: Program, name: string): WebGLUniformLocation | null {
        if (!program.uniforms.has(name)) program.uniforms.set(name, this.gl.getUniformLocation(program.program, name));
        return program.uniforms.get(name) ?? null;
    }

    private set(program: Program, name: string, x: number, y?: number): void {
        const location = this.uniform(program, name);
        if (y === undefined) this.gl.uniform1f(location, x);
        else this.gl.uniform2f(location, x, y);
    }

    private setInt(program: Program, name: string, value: number): void {
        this.gl.uniform1i(this.uniform(program, name), value);
    }

    /** A rectangle in CSS pixels of the board, for a program drawn on a quad. */
    private quad(left: number, top: number, right: number, bottom: number, program: Program): void {
        const gl = this.gl;
        gl.bindBuffer(gl.ARRAY_BUFFER, this.quads);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([left, top, right, top, left, bottom, left, bottom, right, top, right, bottom]), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(program.attribute);
        gl.vertexAttribPointer(program.attribute, 2, gl.FLOAT, false, 0, 0);
        this.set(program, 'u_view', this.view.width, this.view.height);
    }

    /** The picture of a piece, as the board draws it (its set: the --piece-… variables of board.css). */
    private image(role: string, color: Color): HTMLImageElement | null {
        const name = `--piece-${color[0]}${ROLE_LETTER[role] ?? 'P'}`;
        const value = getComputedStyle(this.ground.state.dom.elements.wrap).getPropertyValue(name);
        const url = /url\(["']?([^"')]+)["']?\)/.exec(value)?.[1];
        if (!url) return null;
        let image = this.images.get(url);
        if (!image) {
            image = new Image();
            image.decoding = 'async';
            image.src = url;
            this.images.set(url, image);
        }
        return image;
    }

    private texture(role: string, color: Color, size: number): WebGLTexture | null {
        const image = this.image(role, color);
        if (!image || !image.complete || !image.naturalWidth) return null;
        const pixels = Math.max(16, Math.round(size * this.view.dpr));
        const key = `${image.src}@${pixels}`;
        const known = this.textures.get(key);
        if (known) return known;
        // Drawn at the size it is shown, so that the SVG stays sharp.
        const sheet = document.createElement('canvas');
        sheet.width = sheet.height = pixels;
        sheet.getContext('2d')?.drawImage(image, 0, 0, pixels, pixels);
        const gl = this.gl;
        const texture = gl.createTexture();
        if (!texture) return null;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.textures.set(key, texture);
        return texture;
    }
}
