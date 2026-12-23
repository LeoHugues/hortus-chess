import { Controller } from '@hotwired/stimulus';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import { effectOn, type EffectStyle, MOVE_MS, MoveEffects } from '../chess/ui/MoveEffects.ts';

/** The position of the theme's preview, and the capture each card plays: the bishop takes on f7, check. */
const FEN = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5';
const FROM = 'c4' as Key;
const TO = 'f7' as Key;
/** The capture's effects last about so long: not played again before. */
const PLAYED_MS = 1500;

/**
 * A small board of the theme page (templates/settings/theme.html.twig) that plays a capture with one of the moves'
 * effects: when the card is chosen (the page comes back with it checked), and when the pointer comes over it.
 */
/* stimulusFetch: 'lazy' */
export default class extends Controller<HTMLElement> {
    static values = { effects: String, play: Boolean };

    declare readonly effectsValue: EffectStyle;
    declare readonly playValue: boolean;
    private ground: Api | null = null;
    private effects: MoveEffects | null = null;
    private playing = -Infinity;
    private timers: number[] = [];

    /** The page is morphed (chess/ui/freshness.ts): the board drawn here stays, only the values are taken. */
    private readonly onMorph = (event: Event): void => {
        const { newElement } = (event as CustomEvent<{ newElement?: Element }>).detail;
        if (event.target !== this.element || !newElement) return;
        event.preventDefault();
        for (const { name, value } of newElement.attributes) {
            if (name.startsWith('data-effect-preview-') && this.element.getAttribute(name) !== value) this.element.setAttribute(name, value);
        }
    };

    connect(): void {
        this.ground = Chessground(this.element, { fen: FEN, viewOnly: true, coordinates: false, animation: { enabled: true, duration: MOVE_MS }, drawable: { enabled: false, visible: false } });
        this.effects = new MoveEffects(this.ground, this.effectsValue);
        this.element.addEventListener('turbo:before-morph-element', this.onMorph);
        if (this.playValue) this.later(() => this.play(), 450);
    }

    disconnect(): void {
        this.element.removeEventListener('turbo:before-morph-element', this.onMorph);
        this.timers.forEach((timer) => window.clearTimeout(timer));
        this.timers = [];
        this.effects?.destroy();
        this.ground?.destroy();
        this.effects = null;
        this.ground = null;
    }

    /** Chosen just now: the page came back with this card checked. */
    playValueChanged(value: boolean, previous: boolean | undefined): void {
        if (value && previous === false) this.later(() => this.play(), 250);
    }

    play(): void {
        const ground = this.ground;
        if (!ground || performance.now() - this.playing < PLAYED_MS) return;
        this.playing = performance.now();
        // Back to the position without a move seen: the bishop is on c4 again at once.
        ground.set({ animation: { enabled: false } });
        ground.set({ fen: FEN, lastMove: undefined });
        ground.set({ animation: { enabled: true, duration: MOVE_MS } });
        this.later(() => {
            const effect = effectOn(ground, FROM, TO);
            ground.move(FROM, TO);
            if (effect) this.effects?.show(effect);
        }, 60);
    }

    private later(run: () => void, ms: number): void {
        this.timers.push(window.setTimeout(run, ms));
    }
}
