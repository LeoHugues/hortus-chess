import './stimulus_bootstrap.js';
import './styles/app.css';
import { feedback } from './chess/ui/page.ts';
import { centreBoards } from './chess/ui/BoardCentring.ts';
import { trackVisits } from './chess/ui/history.ts';
import { closeOnBack } from './chess/ui/closeOnBack.ts';
import { closeSheetsOnLeave } from './chess/ui/sheets.ts';
import { watchFrames } from './chess/ui/frames.ts';
import { michelLife } from './chess/ui/MichelLife.ts';
import { keepPagesFresh } from './chess/ui/freshness.ts';
import { releaseCelebrations } from './chess/ui/Celebration.ts';
import { keepNoticesTrue } from './chess/ui/phoneNotices.ts';
import { installPullToRefresh } from './chess/ui/PullToRefresh.ts';

/*
 * Hortus Chess. The pages are rendered by Symfony and navigated with Turbo; the boards come alive with
 * the Stimulus controllers (assets/controllers/*.ts), built on the chess code (assets/chess/).
 */

// Every touch answers under the finger (the phone's own vibrations in the app, see haptics_controller.ts):
// a choice (tabs, pills, options) is a "select", a switch a "toggle", any other button or link a "tick".
document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('button, a, [role=button], label, input[type=checkbox], input[type=radio], summary') : null;
    if (!target || target.closest('[disabled], .cg-wrap, [data-haptic="none"]')) return;
    if (target.matches('label') && target.querySelector('input')) return; // the input inside answers
    const cue = target.matches('input[type=checkbox]') ? 'toggle'
        : target.matches('input[type=radio], .tabbar a, .segmented > *, .pill, .family, .platform, [role=tab], .panel-tabs button') ? 'select'
        : target.dataset.haptic || 'tick';
    feedback().play(cue);
}, true);

// Coming back to a page finds it as it was left (chess/ui/history.ts).
trackVisits();

// In the app, Android's back closes a sheet open on the page before it leaves the screen.
closeOnBack();

// A page left is kept without its sheets: they would come back open, and dead.
closeSheetsOnLeave();

// What a page asks for apart says when it does not come.
watchFrames();

// …and up to date: asked for again behind what is shown, as when the app comes back to the foreground.
keepPagesFresh();

// …or pulled down by the finger, with a pawn and Michel's cap.
installPullToRefresh();

// What has been seen in the app leaves the phone's notifications too.
keepNoticesTrue();

// A level, a streak or a badge won in the middle of an exercise is told once it is over.
releaseCelebrations();

// The board in the middle of the screen, wherever one plays.
centreBoards();
michelLife();

// All of it is here (templates/base.html.twig loads the page anew otherwise).
window.hortusReady = true;
