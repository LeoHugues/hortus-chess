/**
 * What an action earned, shown over the page: the XP that flies up, a level reached, the day's streak,
 * the badges. The reward comes from the server (App\Progress\Reward::toArray).
 */
export interface Reward {
    xp: number;
    levelReached: number | null;
    streak: number | null;
    badges: Array<{ code: string; title: string; description: string; piece: string; tone: string }>;
}

const PIECE_NAMES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };

export function celebrate(reward: Reward | null | undefined): void {
    if (!reward) return;
    if (reward.xp > 0) {
        const chip = document.createElement('div');
        chip.className = 'xp-float';
        chip.textContent = `+${reward.xp} XP`;
        document.body.append(chip);
        setTimeout(() => chip.remove(), 1600);
    }
    const moments: HTMLElement[] = [];
    if (reward.levelReached) {
        moments.push(card('level', `Niveau ${reward.levelReached}`, 'Tu passes un niveau. Continue comme ça !', 'K', 'sun'));
    }
    if (reward.streak && reward.streak > 1) {
        moments.push(card('streak', `${reward.streak} jours de suite`, 'Ta série continue. Reviens demain pour la prolonger.', 'P', 'clay'));
    }
    for (const badge of reward.badges) {
        moments.push(card('badge', badge.title, badge.description, badge.piece, badge.tone));
    }
    showInTurn(moments);
}

function card(kind: string, title: string, text: string, piece: string, tone: string): HTMLElement {
    const dialog = document.createElement('div');
    dialog.className = 'celebration';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.innerHTML = `
        <div class="celebration-card" data-kind="${kind}">
            <span class="arch arch-lg tone-${tone}"><span class="piece-img white ${PIECE_NAMES[piece] ?? 'knight'}"></span></span>
            <p class="label">${kind === 'badge' ? 'Nouveau badge' : kind === 'level' ? 'Niveau supérieur' : 'Série'}</p>
            <h2></h2>
            <p class="muted"></p>
            <button type="button" class="btn btn-primary w-full">Super</button>
        </div>`;
    dialog.querySelector('h2')!.textContent = title;
    dialog.querySelector('.muted')!.textContent = text;
    return dialog;
}

/** A handful of confetti in the app's colours, falling over the page. */
export function confetti(count = 70): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const layer = document.createElement('div');
    layer.className = 'confetti';
    const colours = ['#E8692C', '#F6C453', '#93C06E', '#CDB8F2', '#F0907A', '#F5EDE2'];
    for (let i = 0; i < count; i++) {
        const bit = document.createElement('i');
        bit.style.left = `${Math.random() * 100}%`;
        bit.style.background = colours[i % colours.length]!;
        bit.style.setProperty('--dx', `${(Math.random() - 0.5) * 160}px`);
        bit.style.setProperty('--r', `${(Math.random() - 0.5) * 1080}deg`);
        bit.style.animationDelay = `${Math.random() * 300}ms`;
        bit.style.animationDuration = `${1400 + Math.random() * 900}ms`;
        layer.append(bit);
    }
    document.body.append(layer);
    setTimeout(() => layer.remove(), 2800);
}

function showInTurn(moments: HTMLElement[]): void {
    const next = moments.shift();
    if (!next) return;
    document.body.append(next);
    if (next.querySelector('[data-kind="level"], [data-kind="badge"]')) confetti();
    document.dispatchEvent(new CustomEvent('haptic', { detail: { cue: 'success', pattern: [10, 50, 20] } }));
    const close = () => {
        next.remove();
        showInTurn(moments);
    };
    next.querySelector('button')!.addEventListener('click', close);
    next.addEventListener('click', (event) => event.target === next && close());
}
