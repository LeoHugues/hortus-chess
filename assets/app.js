import './stimulus_bootstrap.js';
import './styles/app.css';

/*
 * Hortus Chess. The pages are rendered by Symfony and navigated with Turbo; the boards come alive with
 * the Stimulus controllers (assets/controllers/*.ts), built on the chess code (assets/chess/).
 */

// Every tap has its small tick on the phone (Hotwire Native bridge, see haptics_controller.ts).
document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('button, a, [role=button], input[type=checkbox]') : null;
    if (target && !target.closest('[disabled], .cg-wrap')) {
        document.dispatchEvent(new CustomEvent('haptic', { detail: { cue: 'tick', pattern: 6 } }));
    }
}, true);
