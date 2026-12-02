/**
 * main.ts: composition root of the browser app.
 *
 * Contract:
 * - Owns the three separate state containers (editor, rehearsal, scoring)
 *   and the display mode. It wires DOM controls to their pure transitions
 *   and asks stage.ts and print.ts to draw. It holds no rules of its own.
 * - Data flow: editor -> show snapshot -> rehearsal -> attempt -> score ->
 *   result -> ghosts on the stage -> cue card.
 * - Skeleton: until the packets land it shows a summary of the bundled
 *   sample show, so `npm run dev` and `npm run build` exercise the
 *   toolchain end to end without calling any stub.
 */

import sample from '../fixtures/wren-halt.show.json';
import type { Show } from './schema';

const show: Show = sample;

function element(tag: string, text: string): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function list(items: readonly string[]): HTMLElement {
  const ul = document.createElement('ul');
  for (const item of items) ul.append(element('li', item));
  return ul;
}

const app = document.querySelector<HTMLElement>('#app');
if (app) {
  app.replaceChildren(
    element('h1', 'GhostSpike'),
    element(
      'p',
      'Skeleton build. The rehearsal loop (watch once, blackout, ghost, retry, cue card) is specified in ' +
        '.kiro/specs/ghost-spike/ and lands in ten small packets.',
    ),
    element('h2', `Sample show: ${show.title}`),
    element('p', `${show.marks.length} spike marks, ${show.props.length} props.`),
    element('h3', 'Crew tracks'),
    list(show.roles.map((role) => role.name)),
    element('h3', 'Cues'),
    list(show.cues.map((cue) => `${cue.label} (${cue.moves.length} moves)`)),
  );
}
