/**
 * styles.ts: the app's stylesheet, as one string.
 *
 * Contract:
 * - APP_STYLES is the whole look: a dark theatre palette (velvet, brass,
 *   warm footlights, a cold ghost glow), the page layout, the panels and
 *   controls, the stage animations, and the print rules for the cue card.
 * - Animations live only on decorative or feedback elements and stop under
 *   reduced motion, both the in-app setting (svg[data-motion='reduced'])
 *   and the system preference. Nothing here hides a mark, a label or a
 *   control.
 * - Layout: the header is sticky at the top of the page and keeps its own
 *   space. On wide screens the page is a fixed viewport shell (no page
 *   scroll): the stage sits in the left column of a two-column grid, centred
 *   in the space left of the control panel, and the panel scrolls on its own
 *   so the stage stays fully in view. Below 1100px everything stacks and the
 *   page scrolls normally, and below 500px of height the shell gives way to
 *   page scrolling too, so a short window never clips the stage. If the stage
 *   still cannot fit (a very large root font, for instance), the stage column
 *   scrolls on its own instead of clipping it: its children never shrink and
 *   it centres them with safe centering, so the top stays reachable. The stage
 *   is sized to fit the viewport under the header (--chrome), never narrower
 *   than 20rem. Nothing is sticky except the header. The scrollbar gutter
 *   is reserved on both edges so the centre never jumps and stays the window
 *   centre. The sidebar keeps the Rehearsal card always open but compact
 *   (tighter padding, gaps and controls, shorter hint), while the other
 *   cards (Spike marks, Props, Crew roles, Cues, Moves) are an accordion:
 *   each collapses to its heading button and starts closed, so the sidebar
 *   stays short and the user opens only the section they need.
 * - Pure data: no DOM access and no imports. main.ts adds it to the page.
 */

export const APP_STYLES = `
  :root {
    color-scheme: dark;
    --ink: #f6eedd;
    --ink-muted: #c2b29b;
    --bg: #09060d;
    --panel: #150f1b;
    --panel-raised: #1d1524;
    --line: #3a2a40;
    --brass: #e8b15a;
    --brass-bright: #ffd38a;
    --velvet: #8e1a2c;
    --ghost: #8fe9ff;
    --ghost-soft: #e6fbff;
    --danger: #ff8a9a;
    --display: 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif;
    --ui: Inter, 'Segoe UI', ui-sans-serif, system-ui, sans-serif;
    font-family: var(--ui);
    background: var(--bg);
    color: var(--ink);
  }
  * { box-sizing: border-box; }
  html { scrollbar-gutter: stable both-edges; }
  body {
    margin: 0;
    overflow-x: clip;
    min-height: 100vh;
    background:
      radial-gradient(ellipse 80% 50% at 35% -10%, rgba(142, 26, 44, 0.32), transparent 70%),
      radial-gradient(ellipse 50% 40% at 100% 0%, rgba(143, 233, 255, 0.07), transparent 70%),
      var(--bg);
  }
  button, input, select { font: inherit; font-size: 0.92rem; }
  button, select, input:not([type='checkbox']) {
    border: 1px solid var(--line);
    border-radius: 8px;
    background: #0f0a13;
    color: var(--ink);
    padding: 0.5rem 0.7rem;
    min-height: 2.3rem;
  }
  input[type='file'] { padding: 0.3rem; max-width: 15rem; }
  input[type='file']::file-selector-button {
    font: inherit;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel-raised);
    color: var(--ink);
    padding: 0.3rem 0.6rem;
    margin-right: 0.5rem;
    cursor: pointer;
  }
  button {
    cursor: pointer;
    background: linear-gradient(#2a1f30, #1d1524);
    font-weight: 600;
    transition: background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease, transform 120ms ease;
  }
  button:hover:not(:disabled) { border-color: var(--brass); box-shadow: 0 0 0 1px rgba(232, 177, 90, 0.35), 0 0 18px rgba(232, 177, 90, 0.18); }
  button:active:not(:disabled) { transform: translateY(1px); }
  button:disabled, input:disabled, select:disabled { cursor: not-allowed; opacity: 0.4; }
  :focus-visible { outline: 3px solid var(--brass-bright); outline-offset: 2px; }
  .button-row { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .rehearsal-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
  .rehearsal-actions button:not(:disabled) {
    background: linear-gradient(#f0c46e, #c98d34);
    color: #1d1006;
    border-color: #ffd38a;
    box-shadow: 0 0 16px rgba(232, 177, 90, 0.25);
  }
  .rehearsal-actions button:not(:disabled):hover { box-shadow: 0 0 0 2px #ffe2a8, 0 0 24px rgba(255, 211, 138, 0.45); }

  .editor-page { height: 100vh; overflow: hidden; padding: 0 1.25rem 1.5rem; display: flex; flex-direction: column; gap: 1rem; max-width: 1680px; margin: 0 auto; }
  .editor-header {
    position: sticky;
    top: 0;
    z-index: 20;
    max-height: 40vh;
    overflow-y: auto;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 1rem 1.5rem;
    padding: 0.75rem 1rem;
    border: 1px solid var(--line);
    border-top: 0;
    border-radius: 0 0 14px 14px;
    background: linear-gradient(180deg, #1d1524, #0f0a13);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
  }
  .brand { display: flex; align-items: center; gap: 0.75rem; min-width: 0; }
  .brand svg { flex: none; filter: drop-shadow(0 0 8px rgba(143, 233, 255, 0.55)); }
  .brand h1 { margin: 0; font-family: var(--display); font-size: 1.75rem; letter-spacing: 0.04em; line-height: 1; color: var(--brass-bright); text-shadow: 0 0 18px rgba(232, 177, 90, 0.35); }
  .brand p { margin: 0.2rem 0 0; color: var(--ink-muted); font-size: 0.82rem; letter-spacing: 0.02em; }
  .title-form { display: flex; align-items: end; gap: 0.5rem; justify-self: center; width: min(100%, 30rem); }
  .title-form .control { flex: 1; min-width: 0; }
  .toolbar { display: flex; align-items: end; gap: 0.5rem; flex-wrap: wrap; justify-content: end; }
  .sound-toggle { display: inline-flex; align-items: center; gap: 0.45rem; }
  .sound-toggle[aria-pressed='true'] { border-color: var(--ghost); color: var(--ghost-soft); box-shadow: 0 0 14px rgba(143, 233, 255, 0.3); }
  .sound-icon { width: 1.05rem; height: 1.05rem; }

  .editor-layout {
    --side: 20rem;
    --chrome: 13rem;
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--side);
    gap: 1rem;
    align-items: stretch;
  }
  .stage-column {
    --stage-ratio: 1.65;
    --stage-width: min(100%, max(20rem, calc((100vh - var(--chrome)) * var(--stage-ratio))));
    grid-column: 1;
    grid-row: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: safe center;
    overflow-y: auto;
    gap: 0.75rem;
  }
  .stage-column > .status-bar, .stage-column > .stage-frame { width: var(--stage-width); flex-shrink: 0; }
  .panel { grid-column: 2; grid-row: 1; min-width: 0; min-height: 0; overflow-y: auto; }
  .stage-frame {
    border: 1px solid #4a2a2f;
    border-radius: 16px;
    overflow: hidden;
    background: #07050a;
    box-shadow: 0 0 0 1px rgba(232, 177, 90, 0.12), 0 24px 60px rgba(0, 0, 0, 0.6), 0 0 80px rgba(142, 26, 44, 0.18);
  }
  .stage-frame svg { display: block; width: 100%; height: auto; touch-action: none; user-select: none; }
  .stage-frame svg text { font-family: var(--ui); }
  .stage-frame svg .gs-valance-title { font-family: var(--display); font-size: 26px; letter-spacing: 3px; font-style: italic; }

  .status-bar { display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 0.9rem; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); min-height: 2.75rem; }
  .phase-pill { flex: none; font-size: 0.72rem; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; padding: 0.3rem 0.6rem; border-radius: 999px; border: 1px solid var(--brass); color: var(--brass-bright); background: rgba(232, 177, 90, 0.1); }
  .status-bar[data-phase='blackout'] .phase-pill { border-color: #4fd18e; color: #b8ffd6; background: rgba(79, 209, 142, 0.1); }
  .status-bar[data-phase='lights-up'] .phase-pill { border-color: var(--ghost); color: var(--ghost-soft); background: rgba(143, 233, 255, 0.1); }
  .status-bar[data-phase='complete'] .phase-pill { border-color: #ffd38a; color: #1d1006; background: #ffd38a; }
  .status-text { margin: 0; color: var(--ink); font-size: 0.95rem; line-height: 1.35; }

  .correction-panel { border: 1px solid rgba(143, 233, 255, 0.45); border-radius: 12px; padding: 0.8rem 1rem; background: linear-gradient(180deg, rgba(6, 26, 34, 0.92), rgba(9, 6, 13, 0.95)); box-shadow: 0 0 26px rgba(143, 233, 255, 0.12); }
  .correction-panel[hidden] { display: none; }
  .correction-panel h2 { margin: 0 0 0.5rem; font-family: var(--display); font-size: 1.1rem; letter-spacing: 0.04em; color: var(--ghost-soft); }
  .correction-list { margin: 0; padding-left: 1.6rem; display: grid; gap: 0.45rem; line-height: 1.45; }
  .correction-list li::marker { color: var(--ghost); font-weight: 800; }

  .panel { display: flex; flex-direction: column; gap: 0.85rem; }
  .card { border: 1px solid var(--line); border-radius: 14px; padding: 0.95rem 1rem 1rem; background: linear-gradient(180deg, var(--panel-raised), var(--panel)); display: flex; flex-direction: column; gap: 0.75rem; box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28); }
  .card form { display: flex; flex-direction: column; gap: 0.6rem; }
  .card h2 { margin: 0; font-family: var(--display); font-size: 1.15rem; letter-spacing: 0.03em; color: var(--brass-bright); display: flex; align-items: center; gap: 0.5rem; }
  .card h2::before { content: ''; width: 0.55rem; height: 0.55rem; border-radius: 2px; background: var(--brass); box-shadow: 0 0 10px rgba(232, 177, 90, 0.6); }
  .rehearsal-card { border-color: rgba(232, 177, 90, 0.45); padding: 0.6rem 0.7rem 0.65rem; gap: 0.45rem; }
  /* The rehearsal card runs tighter than the other cards so the long panel
     needs less scrolling. Scoped here so only this card is affected. */
  .rehearsal-card .control-stack { gap: 0.4rem; }
  .rehearsal-card .control { gap: 0.25rem; }
  .rehearsal-card .control label, .rehearsal-card .control span { font-size: 0.75rem; }
  .rehearsal-card select { padding: 0.35rem 0.5rem; min-height: 1.9rem; }
  .rehearsal-card .mode-toggles { gap: 0.4rem; }
  .rehearsal-card .check { padding: 0.3rem 0.45rem; min-height: 1.9rem; gap: 0.4rem; font-size: 0.8rem; }
  .rehearsal-card .rehearsal-actions { gap: 0.4rem; }
  .rehearsal-card .rehearsal-actions button { padding: 0.35rem 0.5rem; min-height: 1.9rem; font-size: 0.85rem; }
  .rehearsal-card .hint { font-size: 0.78rem; line-height: 1.35; }
  .card-toggle {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex: 1;
    min-width: 0;
    padding: 0;
    min-height: 0;
    border: 0;
    border-radius: 0;
    background: none;
    box-shadow: none;
    text-align: left;
    font-family: var(--display);
    font-size: 1.15rem;
    font-weight: 400;
    letter-spacing: 0.03em;
    color: var(--brass-bright);
    cursor: pointer;
  }
  .card-toggle::after { content: '▸'; margin-left: auto; color: var(--ink-muted); font-size: 0.9rem; transition: transform 160ms ease; }
  .card-toggle[aria-expanded='true']::after { transform: rotate(90deg); }
  .card-toggle:hover:not(:disabled) { border-color: transparent; box-shadow: none; }
  .card-body { display: flex; flex-direction: column; gap: 0.75rem; }
  .card-body[hidden] { display: none; }
  .control-stack { display: flex; flex-direction: column; gap: 0.6rem; }
  .control { display: flex; flex-direction: column; gap: 0.3rem; }
  .control label, .control span { color: var(--ink-muted); font-size: 0.8rem; font-weight: 600; letter-spacing: 0.03em; }
  .mode-toggles { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
  .check { display: flex; align-items: center; gap: 0.55rem; padding: 0.5rem 0.65rem; border: 1px solid var(--line); border-radius: 8px; background: #0f0a13; cursor: pointer; font-size: 0.86rem; color: var(--ink); min-height: 2.3rem; }
  .check input { margin: 0; width: 1rem; height: 1rem; accent-color: var(--brass); flex: none; }
  .check:has(input:checked) { border-color: var(--brass); }
  .hint { color: var(--ink-muted); font-size: 0.84rem; line-height: 1.45; margin: 0; }
  .error { margin: 0; color: #ffe1e5; background: #5c1020; border: 1px solid #a02a40; border-radius: 10px; padding: 0.65rem 0.8rem; white-space: pre-line; }
  .error[hidden] { display: none; }

  svg [role='button'] { cursor: pointer; outline: none; }
  svg [role='button']:focus-visible .gs-hit { stroke: #ffd38a; stroke-width: 3; stroke-dasharray: 4 3; }
  svg .gs-mark:hover .gs-hit { fill: rgba(255, 211, 138, 0.1); }
  svg .gs-prop:hover .gs-hit { fill: rgba(255, 211, 138, 0.12); }

  @keyframes gs-mote { 0% { transform: translate(0, 0); opacity: 0; } 15% { opacity: 0.55; } 85% { opacity: 0.4; } 100% { transform: translate(26px, -70px); opacity: 0; } }
  @keyframes gs-sweep { from { transform: translateX(-24%); } to { transform: translateX(24%); } }
  @keyframes gs-lamp { 0%, 100% { opacity: 1; } 50% { opacity: 0.86; } }
  @keyframes gs-fade { from { opacity: 0.92; } to { opacity: 0; } }
  @keyframes gs-ghost-rise { from { opacity: 0; } to { opacity: 1; } }
  @keyframes gs-ghost-float { from { transform: translateY(2px); } to { transform: translateY(-4px); } }
  @keyframes gs-trail { to { stroke-dashoffset: -32; } }
  @keyframes gs-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
  svg .gs-mote { animation: gs-mote linear infinite; }
  svg .gs-beam-sweep { animation: gs-sweep 14s ease-in-out infinite alternate; }
  svg .gs-lamp-lit { animation: gs-lamp 4.5s ease-in-out infinite; }
  svg .gs-fade { opacity: 0; animation: gs-fade 900ms ease-out both; }
  svg .gs-fade-down { animation-duration: 1100ms; }
  svg .gs-ghost { animation: gs-ghost-rise 900ms ease-out both; }
  svg .gs-ghost-float { animation: gs-ghost-float 2.8s ease-in-out infinite alternate; }
  svg .gs-trail { animation: gs-trail 1.6s linear infinite; }
  svg .gs-target-ring, svg .gs-selected-ring { animation: gs-pulse 1.6s ease-in-out infinite; }
  svg[data-motion='reduced'] *, svg[data-bright='true'] .gs-target-ring, svg[data-bright='true'] .gs-selected-ring { animation: none !important; }
  svg[data-motion='reduced'] .gs-fade { display: none; }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
    svg .gs-fade { display: none; }
  }

  #print-cue-card { display: none; }
  @media print {
    :root { background: #fff; color-scheme: light; }
    body { background: #fff; }
    .editor-page { display: none !important; }
    #print-cue-card { display: block !important; color: #000; background: #fff; font-family: serif; }
  }
  @media (max-width: 1400px) {
    .editor-layout { --side: 16rem; }
  }
  @media (max-width: 1100px) {
    .editor-layout { --chrome: 22rem; grid-template-columns: minmax(0, 1fr); }
    .editor-page { height: auto; overflow: visible; }
    .stage-column, .panel { grid-column: 1; grid-row: auto; }
    .stage-column { min-height: 0; }
    .panel { overflow-y: visible; }
    .editor-header { grid-template-columns: 1fr; }
    .title-form { justify-self: stretch; width: 100%; }
    .toolbar { justify-content: start; }
  }
  @media (max-height: 500px) {
    .editor-page { height: auto; overflow: visible; }
    .panel { overflow-y: visible; }
  }
`;
