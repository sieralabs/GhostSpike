/**
 * main.ts: composition root of the browser app.
 *
 * Contract:
 * - Owns the three separate state containers (editor, rehearsal, scoring)
 *   and the display mode. It wires DOM controls to their pure transitions
 *   and asks stage.ts and print.ts to draw. It holds no rules of its own.
 * - Data flow: editor -> show snapshot -> rehearsal -> attempt -> score ->
 *   result -> ghosts on the stage -> cue card.
 * - Packet 2: mounts the sample show in the stage editor. Mark and prop form
 *   controls become Edit values; rehearsal and scoring containers remain out
 *   of this editor state until their packets land.
 */

import sample from '../fixtures/wren-halt.show.json';
import { applyEdit, fromShow, nextId, toShow } from './editor';
import type { Edit, EditorState } from './editor';
import { bindStageInput, renderStage } from './stage';
import type { StageIntent } from './stage';
import type { Point, Show } from './schema';

const sampleShow: Show = sample;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== '') node.textContent = text;
  return node;
}

function addStyles(): void {
  const style = document.createElement('style');
  style.textContent = `
    :root { color-scheme: dark; font-family: Inter, ui-sans-serif, system-ui, sans-serif; background: #0b1020; color: #e5edf7; }
    body { margin: 0; }
    button, input, select { font: inherit; }
    button, select, input { border: 1px solid #526176; border-radius: 8px; background: #111827; color: #e5edf7; padding: 0.5rem 0.65rem; }
    button { cursor: pointer; background: #243247; }
    button:hover { background: #31435f; }
    button:disabled, input:disabled, select:disabled { cursor: not-allowed; opacity: 0.55; }
    .editor-page { min-height: 100vh; box-sizing: border-box; padding: 1rem; display: flex; flex-direction: column; gap: 1rem; }
    .editor-header { display: flex; flex-wrap: wrap; align-items: end; gap: 1rem; }
    .editor-header h1 { margin: 0; margin-right: auto; }
    .editor-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(17rem, 22rem); gap: 1rem; align-items: start; }
    .stage-frame { border: 1px solid #38465a; border-radius: 12px; overflow: hidden; background: #111827; }
    .stage-frame svg { display: block; width: 100%; height: auto; max-height: calc(100vh - 12rem); }
    .panel { display: flex; flex-direction: column; gap: 1rem; }
    .card { border: 1px solid #38465a; border-radius: 12px; padding: 1rem; background: #111827; display: flex; flex-direction: column; gap: 0.8rem; }
    .card h2 { margin: 0; font-size: 1.1rem; }
    .control { display: flex; flex-direction: column; gap: 0.35rem; }
    .control span { color: #aab8ca; font-size: 0.9rem; }
    .button-row { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .hint { color: #aab8ca; font-size: 0.9rem; line-height: 1.4; margin: 0; }
    .error { margin: 0; color: #fecaca; background: #7f1d1d; border-radius: 8px; padding: 0.65rem; }
    .error[hidden] { display: none; }
    svg [role='button'] { cursor: pointer; }
    svg [role='button']:focus-visible { outline: 3px solid #facc15; outline-offset: 4px; }
    @media (max-width: 900px) { .editor-layout { grid-template-columns: 1fr; } }
  `;
  document.head.append(style);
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

function mount(app: HTMLElement): void {
  addStyles();

  let editorState: EditorState = fromShow(sampleShow);
  let editError: string | null = null;
  const markTokens = new Map<string, string>();
  let nextMarkToken = 1;
  const dirtyControls = new Set<Element>();
  let lastMarkControlId = '';
  let lastPropControlId = '';
  const mode = { bright: false, reducedMotion: false } as const;

  const page = element('div');
  page.className = 'editor-page';

  const header = element('header');
  header.className = 'editor-header';
  const heading = element('h1', 'GhostSpike stage editor');
  const titleInput = document.createElement('input');
  titleInput.value = toShow(editorState).title;
  const titleForm = document.createElement('form');
  titleForm.append(control('Show title', titleInput, 'show-title'));
  const titleButton = element('button', 'Rename show');
  titleButton.type = 'submit';
  titleForm.append(titleButton);
  header.append(heading, titleForm);

  const error = element('p');
  error.className = 'error';
  error.setAttribute('role', 'alert');
  error.hidden = true;

  const layout = element('div');
  layout.className = 'editor-layout';

  const stageFrame = element('div');
  stageFrame.className = 'stage-frame';
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg') as SVGSVGElement;
  stageFrame.append(svg);

  const panel = element('aside');
  panel.className = 'panel';

  const markCard = element('section');
  markCard.className = 'card';
  const markHeading = element('h2', 'Spike marks');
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
  markCard.append(markHeading, markForm, markHint);

  const propCard = element('section');
  propCard.className = 'card';
  const propHeading = element('h2', 'Props');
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
  const propHint = element('p', 'Props are drawn at their preset marks while editing. Cues and roles arrive in the next packet.');
  propHint.className = 'hint';
  propCard.append(propHeading, propForm, propHint);

  panel.append(markCard, propCard);
  layout.append(stageFrame, panel);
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
      editorState = result.state;
      editError = null;
      update();
    } else {
      editError = result.reason;
      renderError();
    }
    return result.ok;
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

  function rebuildMarkOptions(show: Show, selectedId: string): void {
    markSelect.replaceChildren(...show.marks.map((mark) => option(mark.id, `${mark.label} — ${mark.name}`)));
    markSelect.value = selectedId;
    presetSelect.replaceChildren(...show.marks.map((mark) => option(mark.id, `${mark.label} — ${mark.name}`)));
  }

  function rebuildPropOptions(show: Show, selectedId: string): void {
    propSelect.replaceChildren(...show.props.map((prop) => option(prop.id, prop.name)));
    propSelect.value = selectedId;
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

  function update(): void {
    const show = currentShow();
    updateMarkTokens(show);
    const markId = selectedMarkId(show);
    const propId = selectedPropId(show);
    const mark = show.marks.find((item) => item.id === markId);
    const prop = show.props.find((item) => item.id === propId);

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

    const pendingPreset = dirtyControls.has(presetSelect) ? presetSelect.value : null;

    rebuildMarkOptions(show, markId);
    rebuildPropOptions(show, propId);

    if (!dirtyControls.has(titleInput)) setInputValue(titleInput, show.title);
    if (!dirtyControls.has(markLabelInput)) setInputValue(markLabelInput, mark?.label ?? '');
    if (!dirtyControls.has(markNameInput)) setInputValue(markNameInput, mark?.name ?? '');
    if (!dirtyControls.has(propNameInput)) setInputValue(propNameInput, prop?.name ?? '');
    if (prop && !dirtyControls.has(presetSelect)) presetSelect.value = prop.presetMarkId;
    if (prop && dirtyControls.has(presetSelect)) {
      presetSelect.value = pendingPreset && show.marks.some((item) => item.id === pendingPreset) ? pendingPreset : prop.presetMarkId;
    }

    applyMarkButton.disabled = !mark;
    removeMarkButton.disabled = !mark;
    markLabelInput.disabled = !mark;
    markNameInput.disabled = !mark;
    applyPropButton.disabled = !prop;
    removePropButton.disabled = !prop;
    propNameInput.disabled = !prop;
    presetSelect.disabled = !prop;
    addPropButton.disabled = show.marks.length === 0;

    error.hidden = editError === null;
    error.textContent = editError ?? '';

    const focusKey = stageFocusKey();
    renderStage(
      svg,
      {
        show,
        lights: 'up',
        positions: show.props.map((item) => ({ propId: item.id, markId: item.presetMarkId })),
        revealedTargets: [],
        ghosts: [],
        selectedPropId: editorState.selection.kind === 'prop' ? editorState.selection.id : null,
        editable: true,
        markTokens,
      },
      mode,
    );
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

  for (const input of [titleInput, markLabelInput, markNameInput, propNameInput]) {
    input.addEventListener('input', () => dirtyControls.add(input));
  }
  presetSelect.addEventListener('change', () => dirtyControls.add(presetSelect));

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
    dirtyControls.delete(propNameInput);
    dirtyControls.delete(presetSelect);
    const renamed = dispatch({ type: 'rename-prop', id: propId, name: propName });
    if (renamed) dispatch({ type: 'set-preset', id: propId, presetMarkId });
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

  bindStageInput(svg, handleIntent);
  update();
}

const app = document.querySelector<HTMLElement>('#app');
if (app) mount(app);
