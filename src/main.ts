/**
 * main.ts: composition root of the browser app.
 *
 * Contract:
 * - Owns the three separate state containers (editor, rehearsal, scoring)
 *   and the display mode. It wires DOM controls to their pure transitions
 *   and asks stage.ts and print.ts to draw. It holds no rules of its own.
 * - Data flow: editor -> show snapshot -> rehearsal -> attempt -> score ->
 *   result -> ghosts on the stage -> cue card.
 * - Packets 2 to 4: mount the sample show in the stage editor and wire the
 *   rehearsal phase machine. Editor, rehearsal and score-book state stay
 *   separate; scoring is wired into lights up.
 * - Presentation: adds the stylesheet from styles.ts, and plays sound from
 *   audio.ts on phase changes (blackout, lights up with or without ghosts,
 *   next cue, rehearsal complete) and on pick and place. Sound and effects
 *   are output only; they never change a state transition or a result.
 */

import sample from '../fixtures/wren-halt.show.json';
import { applyEdit, fromShow, nextId, toShow } from './editor';
import type { Edit, EditorState } from './editor';
import { previewLength, sceneOf, startRehearsal, step as stepRehearsal } from './rehearsal';
import { EMPTY_SCORE_BOOK, ghostsFor, missedMoveIds, recordResult, scoreAttempt } from './score';
import type { RehearsalAction, RehearsalState } from './rehearsal';
import type { Ghost, ScoreBook } from './score';
import { createSoundboard } from './audio';
import { buildCueCard, printCueCard } from './print';
import { bindStageInput, renderStage } from './stage';
import type { StageIntent, StageView } from './stage';
import { MAX_SHOW_FILE_BYTES, parseShowJson, serializeShow } from './schema';
import { APP_STYLES } from './styles';
import type { MarkId, Move, MoveId, Point, PropId, Show } from './schema';

const sampleShow: Show = sample;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const REMOVED_DRAFT_VALUE = '__ghostspike_removed_draft__';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== '') node.textContent = text;
  return node;
}

function collapsibleCard(
  card: HTMLElement,
  headingText: string,
  bodyId: string,
): { readonly label: HTMLSpanElement; readonly body: HTMLDivElement } {
  const heading = element('h2');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'card-toggle';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', bodyId);
  const label = element('span', headingText);
  label.className = 'card-toggle-label';
  toggle.append(label);
  heading.append(toggle);
  const body = element('div');
  body.className = 'card-body';
  body.id = bodyId;
  body.hidden = true;
  toggle.addEventListener('click', () => {
    body.hidden = !body.hidden;
    toggle.setAttribute('aria-expanded', String(!body.hidden));
  });
  card.append(heading, body);
  return { label, body };
}

function addStyles(): void {
  const style = document.createElement('style');
  style.textContent = APP_STYLES;
  document.head.append(style);
}

function svgNode<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Readonly<Record<string, string>>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NAMESPACE, tag) as SVGElementTagNameMap[K];
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function brandGhost(): SVGSVGElement {
  const icon = svgNode('svg', { viewBox: '-20 -24 40 46', width: '40', height: '46', 'aria-hidden': 'true' });
  icon.append(
    svgNode('path', {
      d: 'M -15 18 L -15 -4 C -15 -15 -8 -21 0 -21 C 8 -21 15 -15 15 -4 L 15 18 Q 12.5 13 10 18 Q 7.5 23 5 18 Q 2.5 13 0 18 Q -2.5 23 -5 18 Q -7.5 13 -10 18 Q -12.5 23 -15 18 Z',
      fill: '#e6fbff',
      'fill-opacity': '0.9',
      stroke: '#8fe9ff',
      'stroke-width': '1.5',
    }),
    svgNode('ellipse', { cx: '-5.5', cy: '-7', rx: '2.6', ry: '3.6', fill: '#1b1030' }),
    svgNode('ellipse', { cx: '5.5', cy: '-7', rx: '2.6', ry: '3.6', fill: '#1b1030' }),
    svgNode('ellipse', { cx: '0', cy: '2.5', rx: '2.4', ry: '3.2', fill: '#1b1030' }),
  );
  return icon;
}

function soundIcon(on: boolean): SVGSVGElement {
  const icon = svgNode('svg', { viewBox: '0 0 24 24', class: 'sound-icon', 'aria-hidden': 'true' });
  icon.append(svgNode('path', { d: 'M4 9h4l5-4v14l-5-4H4z', fill: 'currentColor' }));
  icon.append(
    on
      ? svgNode('path', { d: 'M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' })
      : svgNode('path', { d: 'M16 9l5 6M21 9l-5 6', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }),
  );
  return icon;
}

function checkControl(labelText: string, input: HTMLInputElement, id: string): HTMLElement {
  input.id = id;
  const label = element('label');
  label.className = 'check';
  label.htmlFor = id;
  label.append(input, document.createTextNode(labelText));
  return label;
}

function control(labelText: string, input: HTMLElement, id: string): HTMLElement {
  input.id = id;
  const wrapper = element('div');
  wrapper.className = 'control';
  const label = element('label', labelText);
  label.htmlFor = id;
  wrapper.append(label, input);
  return wrapper;
}

function option(value: string, text: string): HTMLOptionElement {
  const node = document.createElement('option');
  node.value = value;
  node.textContent = text;
  return node;
}

function setInputValue(input: HTMLInputElement | HTMLSelectElement, value: string): void {
  if (document.activeElement !== input) input.value = value;
}

function restoreDraftSelectValue(
  select: HTMLSelectElement,
  dirty: boolean,
  pendingValue: string | null,
  pendingExists: boolean,
  fallbackValue: string,
  removedLabel: string,
): void {
  if (dirty) {
    const invalidated =
      select.dataset.removedDraft === 'true' || pendingValue === REMOVED_DRAFT_VALUE || !pendingValue || !pendingExists;
    if (invalidated) {
      select.dataset.removedDraft = 'true';
      const missing = option(REMOVED_DRAFT_VALUE, `Removed ${removedLabel} — choose a replacement`);
      missing.disabled = true;
      select.append(missing);
      select.value = REMOVED_DRAFT_VALUE;
      return;
    }
    select.removeAttribute('data-removed-draft');
    select.value = pendingValue;
    return;
  }
  select.removeAttribute('data-removed-draft');
  if (fallbackValue) select.value = fallbackValue;
}

function labelForIndex(index: number): string {
  let value = index + 1;
  let label = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    value = Math.floor((value - 1) / 26);
  }
  return label;
}

function nextMarkLabel(taken: readonly string[]): string {
  const labels = new Set(taken.map((label) => label.toUpperCase()));
  let index = 0;
  while (labels.has(labelForIndex(index))) index += 1;
  return labelForIndex(index);
}

function rounded(point: Point): Point {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

interface MoveEditSubmission<TControl> {
  readonly moveId: MoveId;
  readonly currentTargetMarkId: MarkId;
  readonly toMarkId: MarkId;
  readonly note: string;
  readonly dispatch: (edit: Edit) => boolean;
  readonly dirtyControls: { readonly delete: (control: TControl) => void };
  readonly targetControl: TControl;
  readonly noteControl: TControl;
}

/** The preview banner. A track with no move in the cue has nothing to preview. */
export function previewStatusText(step: number, total: number, cueLabel: string): string {
  if (total === 0) return `Nothing to preview for this track in ${cueLabel}. Preview next starts the blackout.`;
  return `Previewing ${cueLabel}: move ${step + 1} of ${total}.`;
}

/** The lights-up banner. It never reports fewer misses than the corrections on show. */
export function lightsUpStatusText(cueLabel: string, missedMoves: number, corrections: number): string {
  const missed = Math.max(missedMoves, corrections);
  return `Lights up: ${cueLabel}; ${missed} move${missed === 1 ? '' : 's'} missed.`;
}

export function submitMoveEdit<TControl>(submission: MoveEditSubmission<TControl>): void {
  let targetValid = true;
  if (submission.currentTargetMarkId !== submission.toMarkId) {
    targetValid = submission.dispatch({ type: 'set-move-target', id: submission.moveId, toMarkId: submission.toMarkId });
    if (targetValid) submission.dirtyControls.delete(submission.targetControl);
  } else {
    submission.dirtyControls.delete(submission.targetControl);
  }
  if (!targetValid) return;

  if (submission.dispatch({ type: 'set-move-note', id: submission.moveId, note: submission.note })) {
    submission.dirtyControls.delete(submission.noteControl);
  }
}

interface PropEditSubmission<TControl> {
  readonly propId: PropId;
  readonly currentPresetMarkId: MarkId;
  readonly name: string;
  readonly presetMarkId: MarkId;
  readonly validate: (edits: readonly Edit[]) => boolean;
  readonly dispatch: (edit: Edit) => boolean;
  readonly dirtyControls: { readonly delete: (control: TControl) => void };
  readonly nameControl: TControl;
  readonly presetControl: TControl;
}

export function submitPropEdit<TControl>(submission: PropEditSubmission<TControl>): void {
  const renameEdit: Edit = { type: 'rename-prop', id: submission.propId, name: submission.name };
  const edits: Edit[] = [renameEdit];
  const presetChanged = submission.currentPresetMarkId !== submission.presetMarkId;
  const presetEdit: Edit = { type: 'set-preset', id: submission.propId, presetMarkId: submission.presetMarkId };
  if (presetChanged) edits.push(presetEdit);

  if (!submission.validate(edits)) return;
  if (!submission.dispatch(renameEdit)) return;
  submission.dirtyControls.delete(submission.nameControl);

  if (!presetChanged) {
    submission.dirtyControls.delete(submission.presetControl);
    return;
  }
  if (submission.dispatch(presetEdit)) submission.dirtyControls.delete(submission.presetControl);
}

function mount(app: HTMLElement): void {
  addStyles();

  let editorState: EditorState = fromShow(sampleShow);
  let editError: string | null = null;
  const markTokens = new Map<string, string>();
  let nextMarkToken = 1;
  const dirtyControls = new Set<Element>();
  let lastMarkControlId = '';
  let lastPropControlId = '';
  let lastRoleControlId = '';
  let lastCueControlId = '';
  let lastMoveControlId = '';
  let selectedRoleId = '';
  let selectedTrackId = '';
  let rehearsalState: RehearsalState | null = null;
  /** A rehearsal set aside by Back to editor, so Start rehearsal resumes it instead of restarting. Cleared by any edit that changes the show, or a new show. */
  type ResumableRehearsalState = Exclude<RehearsalState, { readonly phase: 'choose-track' }>;
  let savedRehearsal: { readonly state: ResumableRehearsalState; readonly scoreBook: ScoreBook; readonly latestGhosts: readonly Ghost[] } | null = null;
  let scoreBook: ScoreBook = EMPTY_SCORE_BOOK;
  let latestGhosts: readonly Ghost[] = [];
  let pickedPropId: PropId | null = null;
  let newMoveDraftActive = false;
  const systemReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  const mode = { bright: false, reducedMotion: systemReducedMotion?.matches ?? false };
  let currentStageView: StageView | null = null;
  const sound = createSoundboard(window);

  const page = element('div');
  page.className = 'editor-page';

  const header = element('header');
  header.className = 'editor-header';
  const brand = element('div');
  brand.className = 'brand';
  const brandText = element('div');
  const heading = element('h1', 'GhostSpike');
  const tagline = element('p', 'Stage editor and blackout rehearsal for substitute stagehands');
  brandText.append(heading, tagline);
  brand.append(brandGhost(), brandText);
  const titleInput = document.createElement('input');
  titleInput.value = toShow(editorState).title;
  const titleForm = document.createElement('form');
  titleForm.className = 'title-form';
  titleForm.append(control('Show title', titleInput, 'show-title'));
  const titleButton = element('button', 'Rename show');
  titleButton.type = 'submit';
  titleForm.append(titleButton);
  const exportButton = element('button', 'Export show');
  exportButton.type = 'button';
  const importInput = document.createElement('input');
  importInput.type = 'file';
  importInput.accept = 'application/json,.json';
  const importControl = control('Import show', importInput, 'import-show');
  const soundButton = element('button');
  soundButton.type = 'button';
  soundButton.className = 'sound-toggle';
  soundButton.title = 'Music and sound effects. Off until you turn them on.';
  const toolbar = element('div');
  toolbar.className = 'toolbar';
  toolbar.append(exportButton, importControl, soundButton);
  header.append(brand, titleForm, toolbar);

  const error = element('p');
  error.className = 'error';
  error.setAttribute('role', 'alert');
  error.hidden = true;

  const layout = element('div');
  layout.className = 'editor-layout';

  const stageColumn = element('div');
  stageColumn.className = 'stage-column';
  const statusBar = element('div');
  statusBar.className = 'status-bar';
  const phasePill = element('span', 'Editor');
  phasePill.className = 'phase-pill';
  const stageFrame = element('div');
  stageFrame.className = 'stage-frame';
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg') as SVGSVGElement;
  stageFrame.append(svg);

  const panel = element('aside');
  panel.className = 'panel';

  const ghostLive = element('div');
  ghostLive.setAttribute('aria-live', 'polite');
  ghostLive.style.position = 'absolute';
  ghostLive.style.width = '1px';
  ghostLive.style.height = '1px';
  ghostLive.style.overflow = 'hidden';
  ghostLive.style.clipPath = 'inset(50%)';
  const correctionPanel = element('section');
  correctionPanel.className = 'correction-panel';
  correctionPanel.hidden = true;
  const correctionHeading = element('h2', 'Corrections');
  const correctionList = element('ol');
  correctionList.className = 'correction-list';
  correctionPanel.append(correctionHeading, correctionList);
  stageFrame.append(ghostLive);

  const rehearsalCard = element('section');
  rehearsalCard.className = 'card rehearsal-card';
  const rehearsalHeading = element('h2', 'Rehearsal');
  const trackSelect = document.createElement('select');
  const rehearsalControls = element('div');
  rehearsalControls.append(control('Track', trackSelect, 'track-select'));
  const brightModeInput = document.createElement('input');
  brightModeInput.type = 'checkbox';
  brightModeInput.checked = mode.bright;
  const reducedMotionInput = document.createElement('input');
  reducedMotionInput.type = 'checkbox';
  reducedMotionInput.checked = mode.reducedMotion;
  const modeToggles = element('div');
  modeToggles.className = 'mode-toggles';
  modeToggles.append(checkControl('Bright blackout', brightModeInput, 'bright-mode'), checkControl('Reduced motion', reducedMotionInput, 'reduced-motion'));
  rehearsalControls.className = 'control-stack';
  rehearsalControls.append(modeToggles);
  const startRehearsalButton = element('button', 'Start rehearsal');
  startRehearsalButton.type = 'button';
  const previewNextButton = element('button', 'Preview next');
  previewNextButton.type = 'button';
  const lightsUpButton = element('button', 'Lights up');
  lightsUpButton.type = 'button';
  const retryButton = element('button', 'Retry missed moves');
  retryButton.type = 'button';
  const nextCueButton = element('button', 'Next cue');
  nextCueButton.type = 'button';
  const printCardButton = element('button', 'Print cue card');
  printCardButton.type = 'button';
  const restartButton = element('button', 'Restart');
  restartButton.type = 'button';
  const backToEditorButton = element('button', 'Back to editor');
  backToEditorButton.type = 'button';
  const rehearsalButtons = element('div');
  rehearsalButtons.className = 'rehearsal-actions';
  rehearsalButtons.append(startRehearsalButton, previewNextButton, lightsUpButton, retryButton, nextCueButton, printCardButton, restartButton, backToEditorButton);
  const rehearsalStatus = element('p', 'Choose a track and start a rehearsal.');
  rehearsalStatus.className = 'status-text';
  rehearsalStatus.setAttribute('aria-live', 'polite');
  statusBar.append(phasePill, rehearsalStatus);
  const rehearsalHint = element('p', 'Lights up scores prop and mark IDs only, records the attempt, and retries just the missed moves.');
  rehearsalHint.className = 'hint';
  rehearsalCard.append(rehearsalHeading, rehearsalControls, rehearsalButtons, rehearsalHint);

  const markCard = element('section');
  markCard.className = 'card';
  const { body: markBody } = collapsibleCard(markCard, 'Spike marks', 'spike-marks-body');
  const markSelect = document.createElement('select');
  const markLabelInput = document.createElement('input');
  const markNameInput = document.createElement('input');
  const markForm = document.createElement('form');
  markForm.append(
    control('Mark', markSelect, 'mark-select'),
    control('Tape label', markLabelInput, 'mark-label'),
    control('Crew name', markNameInput, 'mark-name'),
  );
  const applyMarkButton = element('button', 'Apply mark changes');
  applyMarkButton.type = 'submit';
  const addMarkButton = element('button', 'Add mark');
  addMarkButton.type = 'button';
  const removeMarkButton = element('button', 'Remove mark');
  removeMarkButton.type = 'button';
  const markButtons = element('div');
  markButtons.className = 'button-row';
  markButtons.append(applyMarkButton, addMarkButton, removeMarkButton);
  markForm.append(markButtons);
  const markHint = element(
    'p',
    'Click empty floor or use Add mark to create a mark. Drag a mark to move it, or focus it and use the arrow keys (Shift for larger steps).',
  );
  markHint.className = 'hint';
  markBody.append(markForm, markHint);

  const propCard = element('section');
  propCard.className = 'card';
  const { body: propBody } = collapsibleCard(propCard, 'Props', 'props-body');
  const propSelect = document.createElement('select');
  const propNameInput = document.createElement('input');
  const presetSelect = document.createElement('select');
  const propForm = document.createElement('form');
  propForm.append(
    control('Prop', propSelect, 'prop-select'),
    control('Name', propNameInput, 'prop-name'),
    control('Preset mark', presetSelect, 'preset-select'),
  );
  const applyPropButton = element('button', 'Apply prop changes');
  applyPropButton.type = 'submit';
  const addPropButton = element('button', 'Add prop');
  addPropButton.type = 'button';
  const removePropButton = element('button', 'Remove prop');
  removePropButton.type = 'button';
  const propButtons = element('div');
  propButtons.className = 'button-row';
  propButtons.append(applyPropButton, addPropButton, removePropButton);
  propForm.append(propButtons);
  const propHint = element('p', 'Props are drawn at their preset marks while editing.');
  propHint.className = 'hint';
  propBody.append(propForm, propHint);

  const roleCard = element('section');
  roleCard.className = 'card';
  const { body: roleBody } = collapsibleCard(roleCard, 'Crew roles', 'crew-roles-body');
  const roleSelect = document.createElement('select');
  const roleNameInput = document.createElement('input');
  const roleForm = document.createElement('form');
  roleForm.append(
    control('Role', roleSelect, 'role-select'),
    control('Role name', roleNameInput, 'role-name'),
  );
  const applyRoleButton = element('button', 'Apply role changes');
  applyRoleButton.type = 'submit';
  const addRoleButton = element('button', 'Add role');
  addRoleButton.type = 'button';
  const removeRoleButton = element('button', 'Remove role');
  removeRoleButton.type = 'button';
  const roleButtons = element('div');
  roleButtons.className = 'button-row';
  roleButtons.append(applyRoleButton, addRoleButton, removeRoleButton);
  roleForm.append(roleButtons);
  roleBody.append(roleForm);

  const cueCard = element('section');
  cueCard.className = 'card';
  const { body: cueBody } = collapsibleCard(cueCard, 'Cues', 'cues-body');
  const cueSelect = document.createElement('select');
  const cueLabelInput = document.createElement('input');
  const cueStandbyInput = document.createElement('input');
  const cueForm = document.createElement('form');
  cueForm.append(
    control('Cue', cueSelect, 'cue-select'),
    control('Cue label', cueLabelInput, 'cue-label'),
    control('Standby', cueStandbyInput, 'cue-standby'),
  );
  const applyCueButton = element('button', 'Apply cue changes');
  applyCueButton.type = 'submit';
  const addCueButton = element('button', 'Add cue');
  addCueButton.type = 'button';
  const removeCueButton = element('button', 'Remove cue');
  removeCueButton.type = 'button';
  const cueButtons = element('div');
  cueButtons.className = 'button-row';
  cueButtons.append(applyCueButton, addCueButton, removeCueButton);
  cueForm.append(cueButtons);
  cueBody.append(cueForm);

  const moveCard = element('section');
  moveCard.className = 'card';
  const { label: moveLabel, body: moveBody } = collapsibleCard(moveCard, 'Moves in selected cue', 'moves-body');
  const moveSelect = document.createElement('select');
  const moveTargetSelect = document.createElement('select');
  const moveNoteInput = document.createElement('input');
  const moveForm = document.createElement('form');
  moveForm.append(
    control('Move', moveSelect, 'move-select'),
    control('Target mark', moveTargetSelect, 'move-target'),
    control('Move note', moveNoteInput, 'move-note'),
  );
  const applyMoveButton = element('button', 'Apply move changes');
  applyMoveButton.type = 'submit';
  const removeMoveButton = element('button', 'Remove move');
  removeMoveButton.type = 'button';
  const moveButtons = element('div');
  moveButtons.className = 'button-row';
  moveButtons.append(applyMoveButton, removeMoveButton);
  moveForm.append(moveButtons);

  const addMoveForm = document.createElement('form');
  const newMoveRoleSelect = document.createElement('select');
  const newMovePropSelect = document.createElement('select');
  const newMoveTargetSelect = document.createElement('select');
  const newMoveNoteInput = document.createElement('input');
  addMoveForm.append(
    control('New move role', newMoveRoleSelect, 'new-move-role'),
    control('New move prop', newMovePropSelect, 'new-move-prop'),
    control('New move target', newMoveTargetSelect, 'new-move-target'),
    control('New move note', newMoveNoteInput, 'new-move-note'),
  );
  const addMoveButton = element('button', 'Add move');
  addMoveButton.type = 'submit';
  addMoveForm.append(addMoveButton);
  const moveHint = element('p', 'Moves belong to the selected cue. Role and prop are chosen when the move is added; target and note can be changed afterwards.');
  moveHint.className = 'hint';
  moveBody.append(moveForm, addMoveForm, moveHint);

  panel.append(rehearsalCard, markCard, propCard, roleCard, cueCard, moveCard);
  stageColumn.append(statusBar, stageFrame);
  layout.append(stageColumn, panel);
  page.append(header, error, layout);
  app.replaceChildren(page);

  function currentShow(): Show {
    return toShow(editorState);
  }

  function renderError(): void {
    error.hidden = editError === null;
    error.textContent = editError ?? '';
  }

  function dispatch(edit: Edit): boolean {
    const result = applyEdit(editorState, edit);
    if (result.ok) {
      if (result.state.show !== editorState.show) savedRehearsal = null;
      editorState = result.state;
      editError = null;
      update();
    } else {
      editError = result.reason;
      renderError();
    }
    return result.ok;
  }

  function validateEdits(edits: readonly Edit[]): boolean {
    let candidate = editorState;
    for (const edit of edits) {
      const result = applyEdit(candidate, edit);
      if (!result.ok) {
        editError = result.reason;
        renderError();
        return false;
      }
      candidate = result.state;
    }
    return true;
  }

  function selectedMarkId(show: Show): string {
    const selected = editorState.selection.kind === 'mark' ? editorState.selection.id : markSelect.value;
    if (show.marks.some((mark) => mark.id === selected)) return selected;
    return show.marks[0]?.id ?? '';
  }

  function selectedPropId(show: Show): string {
    const selected = editorState.selection.kind === 'prop' ? editorState.selection.id : propSelect.value;
    if (show.props.some((prop) => prop.id === selected)) return selected;
    return show.props[0]?.id ?? '';
  }

  function currentRoleId(show: Show): string {
    if (show.roles.some((role) => role.id === selectedRoleId)) return selectedRoleId;
    if (show.roles.some((role) => role.id === roleSelect.value)) return roleSelect.value;
    return show.roles[0]?.id ?? '';
  }

  function cueContainingMove(show: Show, moveId: string): string {
    return show.cues.find((cue) => cue.moves.some((move) => move.id === moveId))?.id ?? '';
  }

  function selectedCueId(show: Show): string {
    const selected =
      editorState.selection.kind === 'cue'
        ? editorState.selection.id
        : editorState.selection.kind === 'move'
          ? cueContainingMove(show, editorState.selection.id)
          : cueSelect.value;
    if (show.cues.some((cue) => cue.id === selected)) return selected;
    return show.cues[0]?.id ?? '';
  }

  function selectedMoveId(cue: Show['cues'][number] | undefined): string {
    if (!cue) return '';
    const selected = editorState.selection.kind === 'move' ? editorState.selection.id : moveSelect.value;
    if (cue.moves.some((move) => move.id === selected)) return selected;
    return cue.moves[0]?.id ?? '';
  }

  function moveText(show: Show, move: Move): string {
    const role = show.roles.find((item) => item.id === move.roleId)?.name ?? move.roleId;
    const prop = show.props.find((item) => item.id === move.propId)?.name ?? move.propId;
    const mark = show.marks.find((item) => item.id === move.toMarkId);
    const target = mark ? `${mark.label} — ${mark.name}` : move.toMarkId;
    return `${move.id}: ${role} moves ${prop} to ${target}`;
  }

  function rebuildMarkOptions(show: Show, selectedId: string): void {
    markSelect.replaceChildren(...show.marks.map((mark) => option(mark.id, `${mark.label} — ${mark.name}`)));
    markSelect.value = selectedId;
    presetSelect.replaceChildren(...show.marks.map((mark) => option(mark.id, `${mark.label} — ${mark.name}`)));
    moveTargetSelect.replaceChildren(...show.marks.map((mark) => option(mark.id, `${mark.label} — ${mark.name}`)));
    newMoveTargetSelect.replaceChildren(...show.marks.map((mark) => option(mark.id, `${mark.label} — ${mark.name}`)));
  }

  function rebuildPropOptions(show: Show, selectedId: string): void {
    propSelect.replaceChildren(...show.props.map((prop) => option(prop.id, prop.name)));
    propSelect.value = selectedId;
    newMovePropSelect.replaceChildren(...show.props.map((prop) => option(prop.id, prop.name)));
  }

  function rebuildRoleOptions(show: Show, selectedId: string): void {
    roleSelect.replaceChildren(...show.roles.map((role) => option(role.id, role.name)));
    roleSelect.value = selectedId;
    trackSelect.replaceChildren(...show.roles.map((role) => option(role.id, role.name)));
    newMoveRoleSelect.replaceChildren(...show.roles.map((role) => option(role.id, role.name)));
  }

  function rebuildCueOptions(show: Show, selectedId: string): void {
    cueSelect.replaceChildren(...show.cues.map((cue) => option(cue.id, cue.label)));
    cueSelect.value = selectedId;
  }

  function rebuildMoveOptions(show: Show, cue: Show['cues'][number] | undefined, selectedId: string): void {
    moveSelect.replaceChildren(...(cue?.moves ?? []).map((move) => option(move.id, moveText(show, move))));
    moveSelect.value = selectedId;
  }

  function stageFocusKey(): string | null {
    const active = document.activeElement;
    if (!(active instanceof Element) || !svg.contains(active)) return null;
    const propNode = active.closest('[data-prop-id]');
    const propId = propNode?.getAttribute('data-prop-id');
    if (propId) return `prop:${propId}`;
    const markNode = active.closest('[data-mark-id]');
    const markId = markNode?.getAttribute('data-mark-id');
    if (markId) return `mark:${markId}`;
    return null;
  }

  function restoreStageFocus(key: string | null): void {
    if (!key) return;
    const separator = key.indexOf(':');
    const kind = key.slice(0, separator);
    const id = key.slice(separator + 1);
    const attribute = kind === 'prop' ? 'data-prop-id' : 'data-mark-id';
    const node = [...svg.querySelectorAll(`[${attribute}]`)].find((candidate) => candidate.getAttribute(attribute) === id);
    if (node instanceof SVGElement) node.focus();
  }

  function updateMarkTokens(show: Show): void {
    const live = new Set(show.marks.map((mark) => mark.id));
    for (const id of [...markTokens.keys()]) {
      if (!live.has(id)) markTokens.delete(id);
    }
    for (const mark of show.marks) {
      if (!markTokens.has(mark.id)) {
        markTokens.set(mark.id, `mark-lifetime-${nextMarkToken}`);
        nextMarkToken += 1;
      }
    }
  }

  function performRehearsal(action: RehearsalAction): boolean {
    if (!rehearsalState) return false;
    const next = stepRehearsal(rehearsalState, action);
    if (next === rehearsalState) return false;
    const before = rehearsalState.phase;
    rehearsalState = next;
    if (action.type === 'place') sound.play('place');
    if (action.type === 'next-cue') sound.play('card');
    if (next.phase === 'blackout' && before !== 'blackout') sound.play('blackout');
    else if (next.phase === 'complete' && before !== 'complete') sound.play('win');
    if (rehearsalState.phase !== 'blackout') pickedPropId = null;
    update();
    return true;
  }

  function judgeLightsUp(): void {
    if (!rehearsalState || rehearsalState.phase !== 'blackout') return;
    const result = scoreAttempt(rehearsalState.show, rehearsalState.attempt);
    scoreBook = recordResult(scoreBook, result);
    latestGhosts = ghostsFor(rehearsalState.show, result);
    if (performRehearsal({ type: 'lights-up', missedMoveIds: missedMoveIds(result) })) {
      sound.play(latestGhosts.length > 0 ? 'ghost' : 'reveal');
    }
  }

  function startTrackRehearsal(): void {
    const roleId = trackSelect.value;
    if (!currentShow().roles.some((role) => role.id === roleId)) return;
    if (savedRehearsal && savedRehearsal.state.roleId === roleId) {
      rehearsalState = savedRehearsal.state;
      scoreBook = savedRehearsal.scoreBook;
      latestGhosts = savedRehearsal.latestGhosts;
      savedRehearsal = null;
      pickedPropId = null;
      update();
      return;
    }
    savedRehearsal = null;
    const started = startRehearsal(currentShow());
    rehearsalState = stepRehearsal(started, { type: 'choose-track', roleId });
    scoreBook = EMPTY_SCORE_BOOK;
    latestGhosts = [];
    pickedPropId = null;
    update();
  }

  function rehearsalStatusText(state: RehearsalState | null): string {
    if (!state) return 'Choose a track and start a rehearsal.';
    const cue = state.phase === 'blackout' || state.phase === 'lights-up' ? state.show.cues[state.cueIndex] : undefined;
    switch (state.phase) {
      case 'choose-track':
        return 'Choose a track for the next rehearsal run.';
      case 'preview': {
        const previewCue = state.show.cues[state.cueIndex];
        return previewStatusText(state.step, previewLength(state.show, state.roleId, state.cueIndex), previewCue?.label ?? 'cue');
      }
      case 'blackout':
        return `Blackout: ${cue?.label ?? 'cue'} — ${cue?.standby ?? 'standby'} (attempt ${state.attempt.attemptNo}).`;
      case 'lights-up':
        return lightsUpStatusText(cue?.label ?? 'cue', state.missedMoveIds.length, latestGhosts.length);
      case 'complete':
        return 'Rehearsal complete.';
    }
  }

  function clearNewMoveDraft(): void {
    for (const select of [newMoveRoleSelect, newMovePropSelect, newMoveTargetSelect]) {
      dirtyControls.delete(select);
      select.removeAttribute('data-removed-draft');
    }
    newMoveNoteInput.value = '';
    newMoveDraftActive = false;
  }

  function update(): void {
    const show = currentShow();
    updateMarkTokens(show);
    const markId = selectedMarkId(show);
    const propId = selectedPropId(show);
    const mark = show.marks.find((item) => item.id === markId);
    const prop = show.props.find((item) => item.id === propId);
    selectedRoleId = currentRoleId(show);
    const roleId = selectedRoleId;
    if (rehearsalState && rehearsalState.phase !== 'choose-track') {
      selectedTrackId = rehearsalState.roleId;
    } else if (!show.roles.some((item) => item.id === selectedTrackId)) {
      selectedTrackId = roleId || (show.roles[0]?.id ?? '');
    }
    const role = show.roles.find((item) => item.id === roleId);
    const cueId = selectedCueId(show);
    const cue = show.cues.find((item) => item.id === cueId);
    const moveId = selectedMoveId(cue);
    const move = cue?.moves.find((item) => item.id === moveId);

    if (markId !== lastMarkControlId) {
      dirtyControls.delete(markLabelInput);
      dirtyControls.delete(markNameInput);
      lastMarkControlId = markId;
    }
    if (propId !== lastPropControlId) {
      dirtyControls.delete(propNameInput);
      dirtyControls.delete(presetSelect);
      lastPropControlId = propId;
    }
    if (roleId !== lastRoleControlId) {
      dirtyControls.delete(roleNameInput);
      lastRoleControlId = roleId;
    }
    if (cueId !== lastCueControlId) {
      dirtyControls.delete(cueLabelInput);
      dirtyControls.delete(cueStandbyInput);
      clearNewMoveDraft();
      lastCueControlId = cueId;
    }
    if (moveId !== lastMoveControlId) {
      dirtyControls.delete(moveTargetSelect);
      dirtyControls.delete(moveNoteInput);
      lastMoveControlId = moveId;
    }

    const pendingPreset = dirtyControls.has(presetSelect) ? presetSelect.value : null;
    const pendingMoveTarget = dirtyControls.has(moveTargetSelect) ? moveTargetSelect.value : null;
    const pendingNewMoveRole = newMoveRoleSelect.value || null;
    const pendingNewMoveProp = newMovePropSelect.value || null;
    const pendingNewMoveTarget = newMoveTargetSelect.value || null;

    rebuildMarkOptions(show, markId);
    rebuildPropOptions(show, propId);
    rebuildRoleOptions(show, roleId);
    trackSelect.value = selectedTrackId;
    rebuildCueOptions(show, cueId);
    rebuildMoveOptions(show, cue, moveId);

    if (!dirtyControls.has(titleInput)) setInputValue(titleInput, show.title);
    titleInput.disabled = rehearsalState !== null;
    titleButton.disabled = rehearsalState !== null;
    if (!dirtyControls.has(markLabelInput)) setInputValue(markLabelInput, mark?.label ?? '');
    if (!dirtyControls.has(markNameInput)) setInputValue(markNameInput, mark?.name ?? '');
    if (!dirtyControls.has(propNameInput)) setInputValue(propNameInput, prop?.name ?? '');
    if (!dirtyControls.has(roleNameInput)) setInputValue(roleNameInput, role?.name ?? '');
    if (!dirtyControls.has(cueLabelInput)) setInputValue(cueLabelInput, cue?.label ?? '');
    if (!dirtyControls.has(cueStandbyInput)) setInputValue(cueStandbyInput, cue?.standby ?? '');
    if (!dirtyControls.has(moveNoteInput)) setInputValue(moveNoteInput, move?.note ?? '');

    if (prop) presetSelect.value = prop.presetMarkId;
    if (prop && dirtyControls.has(presetSelect)) {
      presetSelect.value = pendingPreset && show.marks.some((item) => item.id === pendingPreset) ? pendingPreset : prop.presetMarkId;
    }
    if (move) {
      moveTargetSelect.value = move.toMarkId;
      restoreDraftSelectValue(
        moveTargetSelect,
        dirtyControls.has(moveTargetSelect),
        pendingMoveTarget,
        Boolean(pendingMoveTarget && show.marks.some((item) => item.id === pendingMoveTarget)),
        move.toMarkId,
        'mark',
      );
    }

    restoreDraftSelectValue(
      newMoveRoleSelect,
      newMoveDraftActive,
      pendingNewMoveRole,
      Boolean(pendingNewMoveRole && show.roles.some((item) => item.id === pendingNewMoveRole)),
      show.roles.some((item) => item.id === roleId) ? roleId : '',
      'role',
    );
    restoreDraftSelectValue(
      newMovePropSelect,
      newMoveDraftActive,
      pendingNewMoveProp,
      Boolean(pendingNewMoveProp && show.props.some((item) => item.id === pendingNewMoveProp)),
      show.props.some((item) => item.id === propId) ? propId : '',
      'prop',
    );
    restoreDraftSelectValue(
      newMoveTargetSelect,
      newMoveDraftActive,
      pendingNewMoveTarget,
      Boolean(pendingNewMoveTarget && show.marks.some((item) => item.id === pendingNewMoveTarget)),
      show.marks.some((item) => item.id === markId) ? markId : '',
      'mark',
    );
    applyMarkButton.disabled = !mark;
    removeMarkButton.disabled = !mark;
    markLabelInput.disabled = !mark;
    markNameInput.disabled = !mark;
    applyPropButton.disabled = !prop;
    removePropButton.disabled = !prop;
    propNameInput.disabled = !prop;
    presetSelect.disabled = !prop;
    addPropButton.disabled = show.marks.length === 0;

    applyRoleButton.disabled = !role;
    removeRoleButton.disabled = !role;
    roleNameInput.disabled = !role;
    applyCueButton.disabled = !cue;
    removeCueButton.disabled = !cue;
    cueLabelInput.disabled = !cue;
    cueStandbyInput.disabled = !cue;

    applyMoveButton.disabled = !move;
    removeMoveButton.disabled = !move;
    moveTargetSelect.disabled = !move;
    moveNoteInput.disabled = !move;
    const canAddMove = Boolean(cue) && show.roles.length > 0 && show.props.length > 0 && show.marks.length > 0;
    addMoveButton.disabled = !canAddMove;
    newMoveRoleSelect.disabled = !canAddMove;
    newMovePropSelect.disabled = !canAddMove;
    newMoveTargetSelect.disabled = !canAddMove;
    newMoveNoteInput.disabled = !canAddMove;
    moveLabel.textContent = cue ? `Moves in ${cue.label}` : 'Moves in selected cue';

    if (rehearsalState) {
      if (panel.children.length !== 2 || panel.firstElementChild !== rehearsalCard) panel.replaceChildren(rehearsalCard, correctionPanel);
    } else if (panel.children.length !== 6) {
      panel.replaceChildren(rehearsalCard, markCard, propCard, roleCard, cueCard, moveCard);
    }

    const rehearsalPhase = rehearsalState?.phase ?? null;
    trackSelect.disabled = rehearsalPhase !== null && rehearsalPhase !== 'choose-track';
    startRehearsalButton.disabled = !selectedTrackId || (rehearsalPhase !== null && rehearsalPhase !== 'choose-track');
    startRehearsalButton.textContent =
      savedRehearsal && savedRehearsal.state.roleId === selectedTrackId ? 'Resume rehearsal' : 'Start rehearsal';
    previewNextButton.disabled = rehearsalPhase !== 'preview';
    lightsUpButton.disabled = rehearsalPhase !== 'blackout';
    retryButton.disabled = !(rehearsalState?.phase === 'lights-up' && rehearsalState.missedMoveIds.length > 0);
    nextCueButton.disabled = !(rehearsalState?.phase === 'lights-up' && rehearsalState.missedMoveIds.length === 0);
    printCardButton.disabled = rehearsalPhase !== 'complete';
    restartButton.disabled = rehearsalPhase !== 'complete';
    backToEditorButton.disabled = rehearsalPhase === null;
    rehearsalStatus.textContent = rehearsalStatusText(rehearsalState);
    statusBar.dataset.phase = rehearsalPhase ?? 'editor';
    phasePill.textContent = phaseName(rehearsalPhase);

    renderError();

    const focusKey = stageFocusKey();
    const scene = rehearsalState ? sceneOf(rehearsalState) : null;
    const activeGhosts = rehearsalState?.phase === 'lights-up' ? latestGhosts : [];
    ghostLive.textContent = activeGhosts.map((ghost) => ghost.label).join(' ');
    correctionList.replaceChildren(
      ...activeGhosts.map((ghost) => {
        const item = element('li', ghost.label);
        item.setAttribute('data-correction-prop', ghost.propId);
        return item;
      }),
    );
    correctionPanel.hidden = activeGhosts.length === 0;
    sound.setMood(scene?.lights === 'blackout' ? 'blackout' : 'lights');
    currentStageView = {
      show: rehearsalState?.show ?? show,
      lights: scene?.lights ?? 'up',
      positions: scene?.positions ?? show.props.map((item) => ({ propId: item.id, markId: item.presetMarkId })),
      revealedTargets: scene?.revealedTargets ?? [],
      ghosts: activeGhosts,
      selectedPropId: rehearsalState ? pickedPropId : editorState.selection.kind === 'prop' ? editorState.selection.id : null,
      editable: rehearsalState === null,
      markTokens,
    };
    renderStage(
      svg,
      currentStageView,
      { bright: mode.bright, reducedMotion: mode.reducedMotion || Boolean(systemReducedMotion?.matches) },
    );
    const [, , viewWidth = 0, viewHeight = 0] = (svg.getAttribute('viewBox') ?? '').split(' ').map(Number);
    if (viewWidth > 0 && viewHeight > 0) stageColumn.style.setProperty('--stage-ratio', String(viewWidth / viewHeight));
    restoreStageFocus(focusKey);
  }

  function addMarkAt(position: Point): void {
    const show = currentShow();
    const id = nextId('mark', show.marks.map((mark) => mark.id));
    const label = nextMarkLabel(show.marks.map((mark) => mark.label));
    const point = rounded(position);
    if (
      dispatch({
        type: 'add-mark',
        id,
        label,
        name: `Mark ${label}`,
        position: point,
      })
    ) {
      dispatch({ type: 'select', selection: { kind: 'mark', id } });
    }
  }

  function handleIntent(intent: StageIntent): void {
    if (rehearsalState) {
      if (intent.type === 'pick-prop') {
        const scene = sceneOf(rehearsalState);
        if (scene.movableProps.includes(intent.propId)) {
          pickedPropId = intent.propId;
          sound.play('pick');
          update();
        }
        return;
      }
      if (intent.type === 'set-on-mark' && pickedPropId) {
        const propId = pickedPropId;
        pickedPropId = null;
        performRehearsal({ type: 'place', propId, markId: intent.markId });
      }
      return;
    }
    switch (intent.type) {
      case 'add-mark':
        addMarkAt(intent.position);
        return;
      case 'move-mark':
        dispatch({ type: 'move-mark', id: intent.markId, position: rounded(intent.position) });
        return;
      case 'pick-prop':
        dispatch({ type: 'select', selection: { kind: 'prop', id: intent.propId } });
        return;
      case 'set-on-mark':
        dispatch({ type: 'select', selection: { kind: 'mark', id: intent.markId } });
        return;
    }
  }

  for (const input of [titleInput, markLabelInput, markNameInput, propNameInput, roleNameInput, cueLabelInput, cueStandbyInput, moveNoteInput]) {
    input.addEventListener('input', () => dirtyControls.add(input));
  }
  for (const select of [presetSelect, moveTargetSelect]) {
    select.addEventListener('change', () => {
      dirtyControls.add(select);
      select.removeAttribute('data-removed-draft');
    });
  }
  for (const select of [newMoveRoleSelect, newMovePropSelect, newMoveTargetSelect]) {
    select.addEventListener('change', () => {
      newMoveDraftActive = true;
      dirtyControls.add(select);
      select.removeAttribute('data-removed-draft');
    });
  }
  newMoveNoteInput.addEventListener('input', () => {
    newMoveDraftActive = true;
  });

  exportButton.addEventListener('click', () => {
    const show = currentShow();
    const serialized = serializeShow(show);
    if (new TextEncoder().encode(serialized).length > MAX_SHOW_FILE_BYTES) {
      editError = `$: exported show would be larger than ${MAX_SHOW_FILE_BYTES} bytes`;
      renderError();
      return;
    }
    const url = URL.createObjectURL(new Blob([serialized], { type: 'application/json' }));
    const link = element('a');
    link.href = url;
    link.download = `${show.id || 'ghostspike-show'}.show.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  });

  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    if (file.size > MAX_SHOW_FILE_BYTES) {
      editError = `$: show file is larger than ${MAX_SHOW_FILE_BYTES} bytes`;
      renderError();
      return;
    }
    void file.text().then((text) => {
      const parsed = parseShowJson(text);
      if (!parsed.ok) {
        editError = parsed.errors.map((item) => `${item.path}: ${item.message}`).join('\n');
        renderError();
        return;
      }
      editorState = fromShow(parsed.show);
      markTokens.clear();
      dirtyControls.clear();
      lastMarkControlId = '';
      lastPropControlId = '';
      lastRoleControlId = '';
      lastCueControlId = '';
      lastMoveControlId = '';
      clearNewMoveDraft();
      rehearsalState = null;
      savedRehearsal = null;
      scoreBook = EMPTY_SCORE_BOOK;
      latestGhosts = [];
      pickedPropId = null;
      editError = null;
      const restoreKeyboardFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      update();
      if (restoreKeyboardFocus) titleInput.focus();
    }).catch(() => {
      editError = '$: show file could not be read';
      renderError();
    });
  });

  titleForm.addEventListener('submit', (event) => {
    event.preventDefault();
    dirtyControls.delete(titleInput);
    dispatch({ type: 'set-title', title: titleInput.value });
  });

  markSelect.addEventListener('change', () => {
    dirtyControls.delete(markLabelInput);
    dirtyControls.delete(markNameInput);
    if (markSelect.value) dispatch({ type: 'select', selection: { kind: 'mark', id: markSelect.value } });
  });

  propSelect.addEventListener('change', () => {
    dirtyControls.delete(propNameInput);
    dirtyControls.delete(presetSelect);
    if (propSelect.value) dispatch({ type: 'select', selection: { kind: 'prop', id: propSelect.value } });
  });

  markForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!markSelect.value) return;
    dirtyControls.delete(markLabelInput);
    dirtyControls.delete(markNameInput);
    dispatch({ type: 'rename-mark', id: markSelect.value, label: markLabelInput.value, name: markNameInput.value });
  });

  addMarkButton.addEventListener('click', () => {
    const show = currentShow();
    addMarkAt({ x: Math.round(show.stage.width / 2), y: Math.round(show.stage.depth / 3) });
  });

  removeMarkButton.addEventListener('click', () => {
    if (markSelect.value) dispatch({ type: 'remove-mark', id: markSelect.value });
  });

  propForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const propId = propSelect.value;
    const propName = propNameInput.value;
    const presetMarkId = presetSelect.value;
    if (!propId) return;
    const currentProp = currentShow().props.find((prop) => prop.id === propId);
    if (!currentProp) return;
    submitPropEdit({
      propId,
      currentPresetMarkId: currentProp.presetMarkId,
      name: propName,
      presetMarkId,
      validate: validateEdits,
      dispatch,
      dirtyControls,
      nameControl: propNameInput,
      presetControl: presetSelect,
    });
  });

  addPropButton.addEventListener('click', () => {
    const show = currentShow();
    const firstMark = show.marks[0];
    if (!firstMark) return;
    const id = nextId('prop', show.props.map((prop) => prop.id));
    if (
      dispatch({
        type: 'add-prop',
        id,
        name: `New prop ${show.props.length + 1}`,
        presetMarkId: firstMark.id,
      })
    ) {
      dispatch({ type: 'select', selection: { kind: 'prop', id } });
    }
  });

  removePropButton.addEventListener('click', () => {
    if (propSelect.value) dispatch({ type: 'remove-prop', id: propSelect.value });
  });

  roleSelect.addEventListener('change', () => {
    dirtyControls.delete(roleNameInput);
    selectedRoleId = roleSelect.value;
    update();
  });

  roleForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!roleSelect.value) return;
    dirtyControls.delete(roleNameInput);
    dispatch({ type: 'rename-role', id: roleSelect.value, name: roleNameInput.value });
  });

  addRoleButton.addEventListener('click', () => {
    const show = currentShow();
    const id = nextId('role', show.roles.map((role) => role.id));
    const previous = selectedRoleId;
    selectedRoleId = id;
    if (!dispatch({ type: 'add-role', id, name: `New role ${show.roles.length + 1}` })) {
      selectedRoleId = previous;
    }
  });

  removeRoleButton.addEventListener('click', () => {
    if (roleSelect.value) dispatch({ type: 'remove-role', id: roleSelect.value });
  });

  cueSelect.addEventListener('change', () => {
    dirtyControls.delete(cueLabelInput);
    dirtyControls.delete(cueStandbyInput);
    if (cueSelect.value) dispatch({ type: 'select', selection: { kind: 'cue', id: cueSelect.value } });
  });

  cueForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!cueSelect.value) return;
    dirtyControls.delete(cueLabelInput);
    dirtyControls.delete(cueStandbyInput);
    dispatch({ type: 'edit-cue', id: cueSelect.value, label: cueLabelInput.value, standby: cueStandbyInput.value });
  });

  addCueButton.addEventListener('click', () => {
    const show = currentShow();
    const id = nextId('cue', show.cues.map((cue) => cue.id));
    const cueNumber = show.cues.length + 1;
    if (
      dispatch({
        type: 'add-cue',
        id,
        label: `New cue ${cueNumber}`,
        standby: `Standby for new cue ${cueNumber}`,
      })
    ) {
      dispatch({ type: 'select', selection: { kind: 'cue', id } });
    }
  });

  removeCueButton.addEventListener('click', () => {
    if (cueSelect.value) dispatch({ type: 'remove-cue', id: cueSelect.value });
  });

  moveSelect.addEventListener('change', () => {
    dirtyControls.delete(moveTargetSelect);
    dirtyControls.delete(moveNoteInput);
    if (moveSelect.value) dispatch({ type: 'select', selection: { kind: 'move', id: moveSelect.value } });
  });

  moveForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const moveId = moveSelect.value;
    const toMarkId = moveTargetSelect.value;
    const note = moveNoteInput.value;
    if (!moveId) return;
    const currentMove = currentShow().cues.flatMap((cue) => cue.moves).find((move) => move.id === moveId);
    if (!currentMove) return;

    submitMoveEdit({
      moveId,
      currentTargetMarkId: currentMove.toMarkId,
      toMarkId,
      note,
      dispatch,
      dirtyControls,
      targetControl: moveTargetSelect,
      noteControl: moveNoteInput,
    });
  });

  removeMoveButton.addEventListener('click', () => {
    if (moveSelect.value) dispatch({ type: 'remove-move', id: moveSelect.value });
  });

  addMoveForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const cueId = cueSelect.value;
    const roleId = newMoveRoleSelect.value;
    const propId = newMovePropSelect.value;
    const toMarkId = newMoveTargetSelect.value;
    if (!cueId || !roleId || !propId || !toMarkId) return;
    const show = currentShow();
    const id = nextId('move', show.cues.flatMap((cue) => cue.moves.map((move) => move.id)));
    const note = newMoveNoteInput.value;
    const move: Move = {
      id,
      roleId,
      propId,
      toMarkId,
      ...(note === '' ? {} : { note }),
    };
    if (dispatch({ type: 'add-move', cueId, move })) {
      clearNewMoveDraft();
      dispatch({ type: 'select', selection: { kind: 'move', id } });
    }
  });

  brightModeInput.addEventListener('change', () => {
    mode.bright = brightModeInput.checked;
    update();
  });
  reducedMotionInput.addEventListener('change', () => {
    mode.reducedMotion = reducedMotionInput.checked;
    update();
  });
  systemReducedMotion?.addEventListener('change', () => update());

  trackSelect.addEventListener('change', () => {
    if (rehearsalState && rehearsalState.phase !== 'choose-track') {
      selectedTrackId = rehearsalState.roleId;
      trackSelect.value = rehearsalState.roleId;
    } else {
      selectedTrackId = trackSelect.value;
    }
    update();
  });

  startRehearsalButton.addEventListener('click', startTrackRehearsal);
  previewNextButton.addEventListener('click', () => performRehearsal({ type: 'preview-next' }));
  lightsUpButton.addEventListener('click', judgeLightsUp);
  retryButton.addEventListener('click', () => performRehearsal({ type: 'retry' }));
  nextCueButton.addEventListener('click', () => performRehearsal({ type: 'next-cue' }));
  printCardButton.addEventListener('click', () => {
    if (!rehearsalState || rehearsalState.phase !== 'complete') return;
    sound.play('card');
    printCueCard(window, buildCueCard(rehearsalState.show, rehearsalState.roleId, scoreBook));
  });
  restartButton.addEventListener('click', () => performRehearsal({ type: 'restart' }));
  backToEditorButton.addEventListener('click', () => {
    if (rehearsalState && rehearsalState.phase !== 'choose-track') savedRehearsal = { state: rehearsalState, scoreBook, latestGhosts };
    rehearsalState = null;
    pickedPropId = null;
    update();
  });

  function renderSoundButton(enabled: boolean): void {
    soundButton.setAttribute('aria-pressed', String(enabled));
    soundButton.replaceChildren(soundIcon(enabled), document.createTextNode(enabled ? 'Sound on' : 'Sound off'));
  }
  soundButton.addEventListener('click', () => sound.toggle());
  sound.onChange(renderSoundButton);
  renderSoundButton(sound.enabled());

  bindStageInput(svg, handleIntent, () => currentStageView);
  update();
}

function phaseName(phase: RehearsalState['phase'] | null): string {
  switch (phase) {
    case null:
      return 'Editor';
    case 'choose-track':
      return 'Choose track';
    case 'preview':
      return 'Preview';
    case 'blackout':
      return 'Blackout';
    case 'lights-up':
      return 'Lights up';
    case 'complete':
      return 'Complete';
  }
}

if (typeof document !== 'undefined') {
  const app = document.querySelector<HTMLElement>('#app');
  if (app) mount(app);
}
