import type { CoachName } from './coach/Voice.ts';
import * as Michel from './Michel.ts';
import * as Vera from './Vera.ts';

/** What the coaches say outside the game reviewed: line for line the same functions, or this does not compile. */
export type Lines = typeof Michel;

const LINES: Readonly<Record<CoachName, Lines>> = { michel: Michel, vera: Vera };

/** The lines of a coach (App\Settings\Settings::COACHES). */
export const linesOf = (coach: CoachName): Lines => LINES[coach];
