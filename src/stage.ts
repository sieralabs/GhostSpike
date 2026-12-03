/**
 * stage.ts: draws the ground plan in SVG and turns input on it into intents.
 *
 * Contract:
 * - renderStage(svg, view, mode) draws marks, props, ghosts, correction
 *   trails and the blackout from a StageView, over the theatre scenery from
 *   scenery.ts. The scenery group is kept while its key is unchanged, so
 *   its animations run on; everything else is redrawn on each call.
 * - Where each prop, ghost and name pill sits comes from layoutStage in
 *   layout.ts: tape label below each mark's cross, props stacked above it,
 *   a ghost in the next slot, so names never cover a mark.
 * - A ghost is a translucent sheet figure on the mark where its prop
 *   belongs, joined to the misplaced prop by a labelled, numbered trail.
 *   The misplaced prop stays where it was set and is ringed.
 * - A prop that changes mark glides from where it was drawn, unless
 *   reduced motion is on. This reads only the previous drawing.
 * - Every rehearsal intent carries IDs only ("pick up the suitcase", "set it
 *   on mark d"). A placement is the mark element the user activates, by
 *   pointer or keyboard. Nothing is resolved from a screen point, so visual
 *   proximity can never choose an answer.
 * - Pointer and keyboard produce the same intents. DisplayMode (dark or
 *   bright blackout, motion or reduced motion) changes painting only.
 * - Show text is written with textContent, never parsed as HTML: an
 *   imported show file is untrusted input.
 * - Reads Mark.position to draw and never judges. Imports schema.ts, the
 *   Ghost type from score.ts, layout.ts and scenery.ts.
 */

import type { MarkId, Placement, Point, PropId, Show } from './schema';
import type { Ghost } from './score';
import { layoutStage, markLabelBox, MARK_CHIP_Y, MARK_FONT, PILL_FONT } from './layout';
import type { Box } from './layout';
import { ghostFigure, renderScenery, sceneryKey, stageViewBox } from './scenery';

export interface DisplayMode {
  /** Paints the blackout as a bright, high-contrast stage and drops decorative effects. Answers stay hidden. */
  readonly bright: boolean;
  /** Replaces movement with instant steps. */
  readonly reducedMotion: boolean;
}

export interface StageView {
  readonly show: Show;
  readonly lights: 'up' | 'blackout';
  /** Where each prop is drawn. */
  readonly positions: readonly Placement[];
  /** Targets to highlight now. Always empty in a blackout. */
  readonly revealedTargets: readonly Placement[];
  /** Derived by score.ts for the latest attempt; empty until lights up. */
  readonly ghosts: readonly Ghost[];
  readonly selectedPropId: PropId | null;
  /** True in the editor: marks can be added and dragged. */
  readonly editable: boolean;
  /** Editor-only mark lifetime tokens; position-only redraws keep the same token. */
  readonly markTokens?: ReadonlyMap<MarkId, string>;
}

export type StageIntent =
  | { readonly type: 'pick-prop'; readonly propId: PropId }
  | { readonly type: 'set-on-mark'; readonly markId: MarkId }
  /** Editor only: authoring a mark's drawing position, never an answer. */
  | { readonly type: 'move-mark'; readonly markId: MarkId; readonly position: Point }
  | { readonly type: 'add-mark'; readonly position: Point };

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const MARKER_RADIUS = 13;
const MARKER_SPACING = 24;

function clampMarkerCoordinate(value: number, extent: number): number {
  if (extent < MARKER_RADIUS * 2) return extent / 2;
  return Math.min(extent - MARKER_RADIUS, Math.max(MARKER_RADIUS, value));
}

function markerKey(point: Point): string {
  return `${Math.round(point.x * 100)}:${Math.round(point.y * 100)}`;
}

function markersOverlap(a: Point, b: Point): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) < MARKER_SPACING;
}

function* markerOffsets(width: number, depth: number): Generator<Point> {
  yield { x: 0, y: 0 };
  const steps = Math.max(1, Math.ceil(Math.max(width, depth) / MARKER_SPACING) + 1);
  for (let ring = 1; ring <= steps; ring += 1) {
    const ringOffsets: Point[] = [];
    for (let x = -ring; x <= ring; x += 1) {
      for (let y = -ring; y <= ring; y += 1) {
        if (Math.max(Math.abs(x), Math.abs(y)) === ring) ringOffsets.push({ x: x * MARKER_SPACING, y: y * MARKER_SPACING });
      }
    }
    ringOffsets.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y) || b.y - a.y || a.x - b.x);
    yield* ringOffsets;
  }
}

export function correctionMarkerPositions(anchors: readonly Point[], width: number, depth: number): readonly Point[] {
  const clamped = anchors.map((anchor) => ({
    x: clampMarkerCoordinate(anchor.x, width),
    y: clampMarkerCoordinate(anchor.y, depth),
  }));
  const reserved = new Set(clamped.map(markerKey));
  const placed: Point[] = [];

  return clamped.map((anchor) => {
    const anchorKey = markerKey(anchor);
    const fits = (candidate: Point): boolean => {
      const key = markerKey(candidate);
      const reservedByAnother = reserved.has(key) && key !== anchorKey;
      return !reservedByAnother && !placed.some((other) => markersOverlap(candidate, other));
    };
    let position = anchor;
    if (!fits(position)) {
      for (const offset of markerOffsets(width, depth)) {
        const candidate = {
          x: clampMarkerCoordinate(anchor.x + offset.x, width),
          y: clampMarkerCoordinate(anchor.y + offset.y, depth),
        };
        if (fits(candidate)) {
          position = candidate;
          break;
        }
      }
    }
    placed.push(position);
    return position;
  });
}

type Attributes = Readonly<Record<string, string | number>>;

function svgElement<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Attributes = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NAMESPACE, tag) as SVGElementTagNameMap[K];
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

function textNode(text: string, attributes: Attributes): SVGTextElement {
  const node = svgElement('text', { 'pointer-events': 'none', ...attributes });
  node.textContent = text;
  return node;
}

function pointTransform(x: number, y: number): string {
  return `translate(${x} ${y})`;
}

interface Palette {
  readonly planLabel: string;
  readonly tape: string;
  readonly chipFill: string;
  readonly chipStroke: string;
  readonly chipText: string;
  readonly pillFill: string;
  readonly pillStroke: string;
  readonly pillText: string;
  readonly tokenFill: string;
  readonly tokenStroke: string;
}

function paletteFor(lights: StageView['lights'], mode: DisplayMode): Palette {
  if (lights === 'blackout' && mode.bright) {
    return {
      planLabel: '#1f2933',
      tape: '#111827',
      chipFill: '#ffffff',
      chipStroke: '#111827',
      chipText: '#111827',
      pillFill: '#ffffff',
      pillStroke: '#111827',
      pillText: '#111827',
      tokenFill: '#b7791f',
      tokenStroke: '#111827',
    };
  }
  if (lights === 'blackout') {
    // Glow tape: the only marks a deck crew can see in a real blackout.
    return {
      planLabel: '#6f7c9c',
      tape: '#9dffc8',
      chipFill: 'rgba(3, 10, 8, 0.92)',
      chipStroke: '#4fd18e',
      chipText: '#d6ffe6',
      pillFill: 'rgba(6, 8, 14, 0.9)',
      pillStroke: '#3b4766',
      pillText: '#e8ecf7',
      tokenFill: '#b98a3e',
      tokenStroke: '#0b0b10',
    };
  }
  return {
    planLabel: '#d9c7a6',
    tape: '#fbf4e4',
    chipFill: 'rgba(14, 9, 16, 0.9)',
    chipStroke: '#e8b15a',
    chipText: '#fbf4e4',
    pillFill: 'rgba(14, 9, 16, 0.86)',
    pillStroke: '#6b4a2e',
    pillText: '#fbf4e4',
    tokenFill: '#e0a94a',
    tokenStroke: '#2a1608',
  };
}

type PropFigureKind = 'birdcage' | 'lantern' | 'stool' | 'umbrella' | 'suitcase' | 'token';

/**
 * Which detailed figure a prop draws as. The five sample props draw as
 * their object; any other (custom) prop keeps the gold token square, so
 * the editor never loses a prop it cannot draw.
 */
export function propFigureKind(propId: string): PropFigureKind {
  switch (propId) {
    case 'birdcage':
      return 'birdcage';
    case 'lantern':
      return 'lantern';
    case 'stool':
      return 'stool';
    case 'umbrella':
      return 'umbrella';
    case 'suitcase':
      return 'suitcase';
    default:
      return 'token';
  }
}

/** Draws one prop as its object, centred on (0, 0) in about a 26px box. */
function propFigure(kind: PropFigureKind, palette: Palette, selected: boolean): SVGGElement {
  const figure = svgElement('g', { class: 'gs-prop-figure', 'pointer-events': 'none' });
  if (selected) figure.setAttribute('transform', 'scale(1.15)');
  const stroke = selected ? '#fff7d6' : palette.tokenStroke;
  const detail: Attributes = { stroke, 'stroke-width': 1.5, 'stroke-linecap': 'round', 'pointer-events': 'none' };
  switch (kind) {
    case 'birdcage':
      figure.append(
        svgElement('circle', { cx: 0, cy: -12, r: 2, fill: 'none', ...detail }),
        svgElement('path', {
          d: 'M -9 3 L -9 -2 Q -9 -10 0 -10 Q 9 -10 9 -2 L 9 3 Z',
          fill: palette.tokenFill,
          stroke,
          'stroke-width': 1.5,
          'pointer-events': 'none',
        }),
        svgElement('line', { x1: -4, y1: -5, x2: -4, y2: 2, ...detail, 'stroke-width': 1 }),
        svgElement('line', { x1: 0, y1: -6, x2: 0, y2: 2, ...detail, 'stroke-width': 1 }),
        svgElement('line', { x1: 4, y1: -5, x2: 4, y2: 2, ...detail, 'stroke-width': 1 }),
        svgElement('rect', { x: -10, y: 3, width: 20, height: 4, rx: 1, fill: palette.tokenFill, stroke, 'stroke-width': 1.5, 'pointer-events': 'none' }),
      );
      break;
    case 'lantern':
      figure.append(
        svgElement('path', { d: 'M -5 -8 Q 0 -14 5 -8', fill: 'none', ...detail }),
        svgElement('rect', { x: -6, y: -9, width: 12, height: 3, rx: 1, fill: palette.tokenFill, stroke, 'stroke-width': 1.5, 'pointer-events': 'none' }),
        svgElement('rect', { x: -7, y: -6, width: 14, height: 14, rx: 3, fill: palette.tokenFill, stroke, 'stroke-width': 1.5, 'pointer-events': 'none' }),
        svgElement('circle', { cx: 0, cy: 1, r: 3, fill: '#fff2cf', opacity: 0.9, 'pointer-events': 'none' }),
        svgElement('rect', { x: -7, y: 8, width: 14, height: 2.5, rx: 1, fill: palette.tokenFill, stroke, 'stroke-width': 1.5, 'pointer-events': 'none' }),
      );
      break;
    case 'stool':
      figure.append(
        svgElement('ellipse', { cx: 0, cy: -7, rx: 9, ry: 3, fill: palette.tokenFill, stroke, 'stroke-width': 1.5, 'pointer-events': 'none' }),
        svgElement('line', { x1: -6, y1: -5, x2: -9, y2: 10, ...detail, 'stroke-width': 2 }),
        svgElement('line', { x1: 6, y1: -5, x2: 9, y2: 10, ...detail, 'stroke-width': 2 }),
        svgElement('line', { x1: -7.5, y1: 4, x2: 7.5, y2: 4, ...detail, 'stroke-width': 1.5 }),
      );
      break;
    case 'umbrella':
      figure.append(
        svgElement('line', { x1: 0, y1: -13, x2: 0, y2: -11, ...detail }),
        svgElement('path', { d: 'M -11 0 A 11 11 0 0 1 11 0 Z', fill: palette.tokenFill, stroke, 'stroke-width': 1.5, 'pointer-events': 'none' }),
        svgElement('path', { d: 'M -11 0 Q -5.5 -3 0 0 Q 5.5 -3 11 0', fill: 'none', ...detail, 'stroke-width': 1 }),
        svgElement('line', { x1: 0, y1: 0, x2: 0, y2: 10, ...detail, 'stroke-width': 2 }),
        svgElement('path', { d: 'M 0 10 Q 0 13 3 13 Q 5.5 13 5.5 10.5', fill: 'none', ...detail }),
      );
      break;
    case 'suitcase':
      figure.append(
        svgElement('path', { d: 'M -4 -6 L -4 -9 Q -4 -11 -2 -11 L 2 -11 Q 4 -11 4 -9 L 4 -6', fill: 'none', ...detail }),
        svgElement('rect', { x: -10, y: -6, width: 20, height: 14, rx: 2, fill: palette.tokenFill, stroke, 'stroke-width': 1.5, 'pointer-events': 'none' }),
        svgElement('line', { x1: -5, y1: -6, x2: -5, y2: 8, ...detail, 'stroke-width': 1 }),
        svgElement('line', { x1: 5, y1: -6, x2: 5, y2: 8, ...detail, 'stroke-width': 1 }),
        svgElement('rect', { x: -2, y: -1, width: 4, height: 3, rx: 1, fill: stroke, 'pointer-events': 'none' }),
      );
      break;
    case 'token': {
      const size = selected ? 30 : 26;
      figure.append(
        svgElement('rect', {
          x: -size / 2,
          y: -size / 2,
          width: size,
          height: size,
          rx: 5,
          fill: palette.tokenFill,
          stroke,
          'stroke-width': selected ? 3 : 2,
          'pointer-events': 'none',
        }),
        svgElement('path', { d: `M ${-size / 2 + 4} ${-size / 2 + 5} H ${size / 2 - 4}`, stroke: '#fff2cf', 'stroke-width': 2, opacity: 0.55, 'stroke-linecap': 'round', 'pointer-events': 'none' }),
      );
      break;
    }
  }
  return figure;
}

function pill(parent: SVGGElement, box: Box, origin: Point, text: string, fill: string, stroke: string, color: string, extra: Attributes = {}): void {
  const x = box.x - origin.x;
  const y = box.y - origin.y;
  parent.append(
    svgElement('rect', { x, y, width: box.width, height: box.height, rx: box.height / 2, fill, stroke, 'stroke-width': 1.2, ...extra }),
    textNode(text, {
      x: x + box.width / 2,
      y: y + box.height / 2 + PILL_FONT * 0.36,
      'text-anchor': 'middle',
      'font-size': PILL_FONT,
      'font-weight': 600,
      fill: color,
    }),
  );
}

function quadraticPath(from: Point, to: Point): { readonly d: string; readonly middle: Point } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const bend = Math.min(80, length * 0.2);
  const control = { x: (from.x + to.x) / 2 - (dy / length) * bend, y: (from.y + to.y) / 2 + (dx / length) * bend };
  return {
    d: `M ${from.x} ${from.y} Q ${control.x} ${control.y} ${to.x} ${to.y}`,
    middle: { x: (from.x + 2 * control.x + to.x) / 4, y: (from.y + 2 * control.y + to.y) / 4 },
  };
}

/** Where each prop was drawn last time, so a prop that changes mark can glide. */
function previousProps(svg: SVGSVGElement): Map<string, { readonly markId: string; readonly x: number; readonly y: number }> {
  const previous = new Map<string, { readonly markId: string; readonly x: number; readonly y: number }>();
  for (const node of svg.querySelectorAll('[data-prop-id]')) {
    const propId = node.getAttribute('data-prop-id');
    const markId = node.getAttribute('data-on-mark');
    const x = Number(node.getAttribute('data-x'));
    const y = Number(node.getAttribute('data-y'));
    if (propId && markId && Number.isFinite(x) && Number.isFinite(y)) previous.set(propId, { markId, x, y });
  }
  return previous;
}

function glide(node: SVGGElement, dx: number, dy: number): void {
  if (typeof node.animate !== 'function') return;
  node.animate(
    [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0px, 0px)' }],
    { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
}

/** Packet 2 (marks and props), packet 6 (ghosts and trails), packet 7 (modes). */
export function renderStage(svg: SVGSVGElement, view: StageView, mode: DisplayMode): void {
  const { show } = view;
  const { width, depth, wing } = show.stage;
  const palette = paletteFor(view.lights, mode);
  const previous = previousProps(svg);

  svg.setAttribute('viewBox', stageViewBox(width, depth));
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', `Ground plan for ${show.title}`);
  svg.setAttribute('data-editable', String(view.editable));
  svg.setAttribute('data-lights', view.lights);
  svg.setAttribute('data-motion', mode.reducedMotion ? 'reduced' : 'full');
  svg.setAttribute('data-bright', String(mode.bright));

  const sceneryOptions = { width, depth, wing, title: show.title, lights: view.lights, bright: mode.bright, reducedMotion: mode.reducedMotion };
  const key = sceneryKey(sceneryOptions);
  const kept = svg.firstElementChild;
  const scenery = kept?.getAttribute('data-scenery-key') === key ? kept : renderScenery(sceneryOptions);
  svg.replaceChildren(scenery);

  const root = svgElement('g', { 'data-layer': 'plan' });
  svg.append(root);

  const plan = svgElement('g', { 'aria-hidden': 'true' });
  const planLabel = (text: string, x: number, y: number): void => {
    plan.append(textNode(text, { x, y, fill: palette.planLabel, 'font-size': 13, 'letter-spacing': 2.5, 'text-anchor': 'middle', class: 'gs-plan-label' }));
  };
  planLabel('STAGE RIGHT', wing / 2, 30);
  planLabel('STAGE LEFT', width - wing / 2, 30);
  planLabel('UPSTAGE', width / 2, 26);
  planLabel('DOWNSTAGE · AUDIENCE', width / 2, depth - 12);
  root.append(plan);

  const layout = layoutStage(show, view.positions, view.ghosts);
  const marksById = new Map(show.marks.map((mark) => [mark.id, mark]));
  const targetMarkIds = new Set(view.lights === 'up' ? view.revealedTargets.map((target) => target.markId) : []);
  const misplaced = new Set(view.ghosts.map((ghost) => ghost.propId));

  const marksLayer = svgElement('g', { 'data-layer': 'marks' });
  root.append(marksLayer);
  for (const mark of show.marks) {
    const node = svgElement('g', {
      transform: pointTransform(mark.position.x, mark.position.y),
      'data-mark-id': mark.id,
      'data-x': mark.position.x,
      'data-y': mark.position.y,
      'data-label': mark.label,
      'data-name': mark.name,
      tabindex: 0,
      role: 'button',
      'aria-label': `Mark ${mark.label}: ${mark.name}`,
      class: 'gs-mark',
    });
    const lifetime = view.markTokens?.get(mark.id);
    if (lifetime) node.setAttribute('data-lifetime', lifetime);

    node.append(svgElement('circle', { r: 22, fill: 'transparent', 'pointer-events': 'all', class: 'gs-hit' }));
    if (targetMarkIds.has(mark.id)) {
      node.append(
        svgElement('circle', { r: 30, fill: 'url(#gs-pool)', 'pointer-events': 'none' }),
        svgElement('circle', { r: 24, fill: 'none', stroke: '#ffcf5c', 'stroke-width': 4, class: 'gs-target-ring', 'pointer-events': 'none' }),
      );
    }
    for (const [x1, y1, x2, y2] of [[-12, 0, 12, 0], [0, -12, 0, 12]] as const) {
      node.append(svgElement('line', { x1, y1, x2, y2, stroke: palette.tape, 'stroke-width': 5, 'stroke-linecap': 'square', 'pointer-events': 'none' }));
    }
    const chip = markLabelBox(mark);
    node.append(
      svgElement('rect', {
        x: chip.x - mark.position.x,
        y: chip.y - mark.position.y,
        width: chip.width,
        height: chip.height,
        rx: 4,
        fill: palette.chipFill,
        stroke: palette.chipStroke,
        'stroke-width': 1.4,
        // The chip belongs to its mark: a click on it selects the mark, never adds one.
        'pointer-events': 'all',
      }),
      textNode(mark.label, { x: 0, y: MARK_CHIP_Y + MARK_FONT * 0.36, fill: palette.chipText, 'font-size': MARK_FONT, 'font-weight': 700, 'text-anchor': 'middle', 'letter-spacing': 0.5 }),
    );
    marksLayer.append(node);
  }

  const propsLayer = svgElement('g', { 'data-layer': 'props' });
  root.append(propsLayer);
  for (const prop of show.props) {
    const slot = layout.props.get(prop.id);
    if (!slot) continue;
    const selected = view.selectedPropId === prop.id;
    const node = svgElement('g', {
      transform: pointTransform(slot.center.x, slot.center.y),
      'data-prop-id': prop.id,
      'data-on-mark': slot.markId,
      'data-x': slot.center.x,
      'data-y': slot.center.y,
      tabindex: 0,
      role: 'button',
      'aria-label': `Prop: ${prop.name}`,
      class: selected ? 'gs-prop gs-prop-selected' : 'gs-prop',
    });
    const body = svgElement('g', { class: 'gs-prop-body' });
    body.append(svgElement('circle', { r: 19, fill: 'transparent', 'pointer-events': 'all', class: 'gs-hit' }));
    if (misplaced.has(prop.id) && view.lights === 'up') {
      body.append(svgElement('circle', { r: 21, fill: 'none', stroke: '#ff6b81', 'stroke-width': 2.5, 'stroke-dasharray': '5 4', 'pointer-events': 'none' }));
    }
    if (selected) body.append(svgElement('circle', { r: 22, fill: 'none', stroke: '#fff7d6', 'stroke-width': 3, class: 'gs-selected-ring', 'pointer-events': 'none' }));
    body.append(propFigure(propFigureKind(prop.id), palette, selected));
    pill(body, slot.label, slot.center, prop.name, palette.pillFill, selected ? '#fff7d6' : palette.pillStroke, palette.pillText, { 'pointer-events': 'all' });
    node.append(body);
    propsLayer.append(node);

    const before = previous.get(prop.id);
    if (!mode.reducedMotion && before && before.markId !== slot.markId) glide(body, before.x - slot.center.x, before.y - slot.center.y);
  }

  if (view.ghosts.length === 0) return;
  const ghostsLayer = svgElement('g', { 'data-layer': 'ghosts' });
  root.append(ghostsLayer);

  const visibleGhosts = view.ghosts.flatMap((ghost, index) => {
    const slot = layout.ghosts[index];
    const fromMark = marksById.get(ghost.fromMarkId);
    if (!slot || !fromMark) return [];
    const from = layout.props.get(ghost.propId)?.center ?? fromMark.position;
    return [{ ghost, slot, from, trail: quadraticPath(from, slot.center) }];
  });
  const badgePositions = correctionMarkerPositions(
    visibleGhosts.map(({ trail }) => trail.middle),
    width,
    depth,
  );

  for (const [ghostIndex, { ghost, slot, from, trail }] of visibleGhosts.entries()) {
    const group = svgElement('g', { 'data-ghost-prop': ghost.propId, 'aria-label': ghost.label, class: 'gs-ghost' });
    group.style.animationDelay = `${ghostIndex * 0.18}s`;

    if (ghost.fromMarkId !== ghost.atMarkId && (from.x !== slot.center.x || from.y !== slot.center.y)) {
      group.append(
        svgElement('path', { d: trail.d, fill: 'none', stroke: '#8fe9ff', 'stroke-width': 7, opacity: 0.18, 'pointer-events': 'none' }),
        svgElement('path', {
          d: trail.d,
          fill: 'none',
          stroke: '#8fe9ff',
          'stroke-width': 3,
          'stroke-dasharray': '9 7',
          'stroke-linecap': 'round',
          'marker-end': 'url(#ghost-arrowhead)',
          class: 'gs-trail',
          'pointer-events': 'none',
        }),
      );
    }

    const ghostNode = svgElement('g', { transform: pointTransform(slot.center.x, slot.center.y), 'pointer-events': 'none' });
    const floating = svgElement('g', { class: 'gs-ghost-float' });
    floating.append(ghostFigure());
    const name = show.props.find((prop) => prop.id === ghost.propId)?.name ?? ghost.propId;
    pill(floating, slot.label, slot.center, name, 'rgba(6, 26, 34, 0.9)', '#8fe9ff', '#e6fbff');
    ghostNode.append(floating);
    group.append(ghostNode);

    const badge = badgePositions[ghostIndex] ?? { x: width / 2, y: depth / 2 };
    const badgeNode = svgElement('g', { transform: pointTransform(badge.x, badge.y), 'pointer-events': 'none' });
    badgeNode.append(
      svgElement('circle', { r: 14, fill: '#061a22', stroke: '#8fe9ff', 'stroke-width': 2 }),
      textNode(String(ghostIndex + 1), { x: 0, y: 4.5, fill: '#e6fbff', 'font-size': 14, 'font-weight': 700, 'text-anchor': 'middle' }),
    );
    group.append(badgeNode);
    ghostsLayer.append(group);
  }
}

function svgPoint(svg: SVGSVGElement, event: PointerEvent): Point | null {
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  return { x: point.x, y: point.y };
}

function closestData(target: EventTarget | null, attribute: string): Element | null {
  if (!(target instanceof Element)) return null;
  return target.closest(`[${attribute}]`);
}

function editable(svg: SVGSVGElement): boolean {
  return svg.getAttribute('data-editable') === 'true';
}

function numericAttribute(node: Element, name: string): number | null {
  const value = Number(node.getAttribute(name));
  return Number.isFinite(value) ? value : null;
}

function markNodeById(svg: SVGSVGElement, markId: MarkId): Element | null {
  return [...svg.querySelectorAll('[data-mark-id]')].find((node) => node.getAttribute('data-mark-id') === markId) ?? null;
}

function markFingerprint(node: Element): string {
  const lifetime = node.getAttribute('data-lifetime');
  if (lifetime) return `lifetime:${lifetime}`;
  return JSON.stringify([node.getAttribute('data-label'), node.getAttribute('data-name')]);
}

function capturePointer(svg: SVGSVGElement, pointerId: number): boolean {
  try {
    svg.setPointerCapture(pointerId);
    return true;
  } catch {
    return false;
  }
}

function releasePointer(svg: SVGSVGElement, pointerId: number): void {
  try {
    if (svg.hasPointerCapture(pointerId)) svg.releasePointerCapture(pointerId);
  } catch {
    return;
  }
}

/** Wires pointer and keyboard on the stage; returns an unbind function. Packets 2 and 7. */
export function bindStageInput(
  svg: SVGSVGElement,
  onIntent: (intent: StageIntent) => void,
  viewForKey: () => StageView | null = () => null,
): () => void {
  const drags = new Map<number, { readonly markId: MarkId; readonly fingerprint: string; moved: boolean }>();

  const dragIsCurrent = (drag: { readonly markId: MarkId; readonly fingerprint: string }): boolean => {
    const currentMark = markNodeById(svg, drag.markId);
    return currentMark !== null && markFingerprint(currentMark) === drag.fingerprint;
  };

  const endDrag = (pointerId: number): void => {
    drags.delete(pointerId);
    releasePointer(svg, pointerId);
  };

  const pruneDrags = (): void => {
    for (const [pointerId, drag] of drags) {
      if (!dragIsCurrent(drag)) endDrag(pointerId);
    }
  };

  const onPointerDown = (event: PointerEvent): void => {
    const propNode = closestData(event.target, 'data-prop-id');
    if (propNode) return;

    const markNode = closestData(event.target, 'data-mark-id');
    if (markNode && editable(svg)) {
      const markId = markNode.getAttribute('data-mark-id');
      if (!markId) return;
      pruneDrags();
      if ([...drags.values()].some((drag) => drag.markId === markId)) return;
      if (!capturePointer(svg, event.pointerId)) return;
      drags.set(event.pointerId, { markId, fingerprint: markFingerprint(markNode), moved: false });
      event.preventDefault();
      return;
    }

    const background =
      event.target === svg ||
      (event.target instanceof Element && event.target.hasAttribute('data-stage-background'));
    if (background && editable(svg)) {
      const point = svgPoint(svg, event);
      if (!point) return;
      onIntent({ type: 'add-mark', position: point });
      event.preventDefault();
    }
  };

  const onPointerMove = (event: PointerEvent): void => {
    const drag = drags.get(event.pointerId);
    if (!drag) return;
    if (!dragIsCurrent(drag)) {
      endDrag(event.pointerId);
      return;
    }
    const point = svgPoint(svg, event);
    if (!point) return;
    drag.moved = true;
    onIntent({ type: 'move-mark', markId: drag.markId, position: point });
    event.preventDefault();
  };

  const finishDrag = (event: PointerEvent, activateMark: boolean): void => {
    const drag = drags.get(event.pointerId);
    if (!drag) return;
    const unchanged = dragIsCurrent(drag);
    endDrag(event.pointerId);
    if (activateMark && !drag.moved && unchanged) onIntent({ type: 'set-on-mark', markId: drag.markId });
  };

  const onPointerUp = (event: PointerEvent): void => finishDrag(event, true);
  const onPointerCancel = (event: PointerEvent): void => finishDrag(event, false);

  const onClick = (event: MouseEvent): void => {
    const propNode = closestData(event.target, 'data-prop-id');
    if (propNode) {
      const propId = propNode.getAttribute('data-prop-id');
      if (propId) onIntent({ type: 'pick-prop', propId });
      return;
    }
    const markNode = closestData(event.target, 'data-mark-id');
    if (markNode) {
      const markId = markNode.getAttribute('data-mark-id');
      if (markId) onIntent({ type: 'set-on-mark', markId });
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const propNode = closestData(event.target, 'data-prop-id');
    const markNode = closestData(event.target, 'data-mark-id');

    if ((event.key === 'Enter' || event.key === ' ') && propNode) {
      const propId = propNode.getAttribute('data-prop-id');
      if (propId) onIntent({ type: 'pick-prop', propId });
      event.preventDefault();
      return;
    }

    const view = viewForKey();
    const keyIntent = view && !event.ctrlKey && !event.metaKey && !event.altKey ? intentForKey(event.key, view) : null;
    if (keyIntent) {
      onIntent(keyIntent);
      event.preventDefault();
      return;
    }

    if (!markNode) return;
    const markId = markNode.getAttribute('data-mark-id');
    if (!markId) return;

    if (event.key === 'Enter' || event.key === ' ') {
      onIntent({ type: 'set-on-mark', markId });
      event.preventDefault();
      return;
    }

    if (!editable(svg)) return;
    const arrows: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const delta = arrows[event.key];
    if (!delta) return;
    const x = numericAttribute(markNode, 'data-x');
    const y = numericAttribute(markNode, 'data-y');
    if (x === null || y === null) return;
    const scale = event.shiftKey ? 10 : 1;
    onIntent({
      type: 'move-mark',
      markId,
      position: { x: x + delta.x * scale, y: y + delta.y * scale },
    });
    event.preventDefault();
  };

  const onLostPointerCapture = (event: PointerEvent): void => {
    drags.delete(event.pointerId);
  };

  svg.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerCancel);
  svg.addEventListener('lostpointercapture', onLostPointerCapture);
  svg.addEventListener('click', onClick);
  svg.addEventListener('keydown', onKeyDown);

  return () => {
    for (const pointerId of drags.keys()) releasePointer(svg, pointerId);
    drags.clear();
    svg.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    svg.removeEventListener('lostpointercapture', onLostPointerCapture);
    svg.removeEventListener('click', onClick);
    svg.removeEventListener('keydown', onKeyDown);
  };
}

/** Keyboard shortcut mapping, e.g. the key "D" sets the picked prop on mark D. */
export function intentForKey(key: string, view: StageView): StageIntent | null {
  if (key.length !== 1) return null;
  const wanted = key.toLocaleUpperCase();
  const mark = view.show.marks.find((item) => item.label.toLocaleUpperCase() === wanted);
  return mark ? { type: 'set-on-mark', markId: mark.id } : null;
}
