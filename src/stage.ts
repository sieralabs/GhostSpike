/**
 * stage.ts: draws the ground plan in SVG and turns input on it into intents.
 *
 * Contract:
 * - renderStage(svg, view, mode) draws marks, props, ghosts, correction
 *   trails and the blackout from a StageView. It keeps no state of its own;
 *   call it again with a new view to redraw.
 * - Every rehearsal intent carries IDs only ("pick up the suitcase", "set it
 *   on mark d"). A placement is the mark element the user activates, by
 *   pointer or keyboard. Nothing snaps to the nearest mark, so visual
 *   proximity can never choose an answer.
 * - Pointer and keyboard produce the same intents. DisplayMode (dark or
 *   bright blackout, motion or reduced motion) changes painting only.
 * - Show text is written with textContent, never parsed as HTML: an
 *   imported show file is untrusted input.
 * - Reads Mark.position to draw and never judges. Imports schema.ts and the
 *   Ghost type from score.ts.
 */

import type { MarkId, Placement, Point, PropId, Show } from './schema';
import type { Ghost } from './score';

export interface DisplayMode {
  /** Paints the blackout as a bright, high-contrast stage. Answers stay hidden. */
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
const PROP_OFFSETS: readonly Point[] = [
  { x: 0, y: 0 },
  { x: 44, y: 0 },
  { x: -44, y: 0 },
  { x: 0, y: 44 },
  { x: 0, y: -44 },
  { x: 44, y: 44 },
  { x: -44, y: 44 },
  { x: 44, y: -44 },
  { x: -44, y: -44 },
];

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

function svgElement<K extends keyof SVGElementTagNameMap>(tag: K): SVGElementTagNameMap[K] {
  return document.createElementNS(SVG_NAMESPACE, tag) as SVGElementTagNameMap[K];
}

function setText(node: SVGTextElement, text: string, x: number, y: number): SVGTextElement {
  node.setAttribute('x', String(x));
  node.setAttribute('y', String(y));
  node.textContent = text;
  return node;
}

function addPlanLabel(parent: SVGGElement, text: string, x: number, y: number, fill: string, size = 16): void {
  const label = setText(svgElement('text'), text, x, y);
  label.setAttribute('fill', fill);
  label.setAttribute('font-size', String(size));
  label.setAttribute('text-anchor', 'middle');
  label.setAttribute('pointer-events', 'none');
  parent.append(label);
}

function propOffset(index: number): Point {
  if (index === 0) return { x: 0, y: 0 };
  const shifted = index - 1;
  const outer = PROP_OFFSETS.length - 1;
  const base = PROP_OFFSETS[(shifted % outer) + 1] ?? { x: 0, y: 0 };
  const scale = Math.floor(shifted / outer) + 1;
  return { x: base.x * scale, y: base.y * scale };
}

function pointTransform(x: number, y: number): string {
  return `translate(${x} ${y})`;
}

/** Packet 2 (marks and props), packet 6 (ghosts and trails), packet 7 (modes). */
export function renderStage(svg: SVGSVGElement, view: StageView, mode: DisplayMode): void {
  const { show } = view;
  const { width, depth, wing } = show.stage;
  const blackout = view.lights === 'blackout';
  const floorFill = blackout ? (mode.bright ? '#f4f0df' : '#060910') : '#1f2933';
  const wingFill = blackout ? (mode.bright ? '#ddd6bd' : '#101521') : '#151d26';
  const line = blackout ? (mode.bright ? '#1f2933' : '#d8e2ef') : '#7d8fa3';
  const markFill = blackout ? (mode.bright ? '#111827' : '#f8fafc') : '#dbe7f3';
  const targetStroke = '#facc15';
  const propFill = '#c084fc';
  const propStroke = view.selectedPropId ? '#f8fafc' : '#312e81';

  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${width} ${depth}`);
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', `Ground plan for ${show.title}`);
  svg.setAttribute('data-editable', String(view.editable));

  const root = svgElement('g');
  svg.append(root);

  const floor = svgElement('rect');
  floor.setAttribute('x', '0');
  floor.setAttribute('y', '0');
  floor.setAttribute('width', String(width));
  floor.setAttribute('height', String(depth));
  floor.setAttribute('fill', wingFill);
  floor.setAttribute('data-stage-background', 'true');
  root.append(floor);

  const playingArea = svgElement('rect');
  playingArea.setAttribute('x', String(wing));
  playingArea.setAttribute('y', '0');
  playingArea.setAttribute('width', String(Math.max(0, width - wing * 2)));
  playingArea.setAttribute('height', String(depth));
  playingArea.setAttribute('fill', floorFill);
  playingArea.setAttribute('stroke', line);
  playingArea.setAttribute('stroke-width', '2');
  playingArea.setAttribute('data-stage-background', 'true');
  root.append(playingArea);

  addPlanLabel(root, 'STAGE RIGHT', wing / 2, 32, line, 14);
  addPlanLabel(root, 'STAGE LEFT', width - wing / 2, 32, line, 14);
  addPlanLabel(root, 'UPSTAGE', width / 2, 26, line, 13);
  addPlanLabel(root, 'DOWNSTAGE — AUDIENCE', width / 2, depth - 12, line, 13);

  const targetMarkIds = new Set(view.lights === 'up' ? view.revealedTargets.map((target) => target.markId) : []);
  const marksLayer = svgElement('g');
  marksLayer.setAttribute('data-layer', 'marks');
  root.append(marksLayer);

  for (const mark of show.marks) {
    const node = svgElement('g');
    node.setAttribute('transform', pointTransform(mark.position.x, mark.position.y));
    node.setAttribute('data-mark-id', mark.id);
    node.setAttribute('data-x', String(mark.position.x));
    node.setAttribute('data-y', String(mark.position.y));
    node.setAttribute('data-label', mark.label);
    node.setAttribute('data-name', mark.name);
    const lifetime = view.markTokens?.get(mark.id);
    if (lifetime) node.setAttribute('data-lifetime', lifetime);
    node.setAttribute('tabindex', '0');
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', `Mark ${mark.label}: ${mark.name}`);

    const hitArea = svgElement('circle');
    hitArea.setAttribute('r', '22');
    hitArea.setAttribute('fill', 'none');
    hitArea.setAttribute('pointer-events', 'all');
    node.append(hitArea);

    if (targetMarkIds.has(mark.id)) {
      const target = svgElement('circle');
      target.setAttribute('r', '24');
      target.setAttribute('fill', 'none');
      target.setAttribute('stroke', targetStroke);
      target.setAttribute('stroke-width', '5');
      target.setAttribute('opacity', '0.9');
      node.append(target);
    }

    const horizontal = svgElement('line');
    horizontal.setAttribute('x1', '-10');
    horizontal.setAttribute('y1', '0');
    horizontal.setAttribute('x2', '10');
    horizontal.setAttribute('y2', '0');
    horizontal.setAttribute('stroke', markFill);
    horizontal.setAttribute('stroke-width', '4');
    horizontal.setAttribute('stroke-linecap', 'round');
    node.append(horizontal);

    const vertical = svgElement('line');
    vertical.setAttribute('x1', '0');
    vertical.setAttribute('y1', '-10');
    vertical.setAttribute('x2', '0');
    vertical.setAttribute('y2', '10');
    vertical.setAttribute('stroke', markFill);
    vertical.setAttribute('stroke-width', '4');
    vertical.setAttribute('stroke-linecap', 'round');
    node.append(vertical);

    const label = setText(svgElement('text'), mark.label, 0, 37);
    label.setAttribute('fill', markFill);
    label.setAttribute('font-size', '15');
    label.setAttribute('font-weight', '700');
    label.setAttribute('text-anchor', 'middle');
    label.setAttribute('pointer-events', 'none');
    node.append(label);
    marksLayer.append(node);
  }

  const positions = new Map(view.positions.map((placement) => [placement.propId, placement.markId]));
  const marksById = new Map(show.marks.map((mark) => [mark.id, mark]));
  const propsLayer = svgElement('g');
  propsLayer.setAttribute('data-layer', 'props');
  root.append(propsLayer);

  const drawnPerMark = new Map<MarkId, number>();
  for (const prop of show.props) {
    const markId = positions.get(prop.id) ?? prop.presetMarkId;
    const mark = marksById.get(markId);
    if (!mark) continue;
    const index = drawnPerMark.get(markId) ?? 0;
    drawnPerMark.set(markId, index + 1);
    const offset = propOffset(index);

    const node = svgElement('g');
    node.setAttribute('transform', pointTransform(mark.position.x + offset.x, mark.position.y + offset.y));
    node.setAttribute('data-prop-id', prop.id);
    node.setAttribute('tabindex', '0');
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', `Prop: ${prop.name}`);

    const hitArea = svgElement('circle');
    hitArea.setAttribute('r', '20');
    hitArea.setAttribute('fill', 'none');
    hitArea.setAttribute('pointer-events', 'all');
    node.append(hitArea);

    const body = svgElement('circle');
    body.setAttribute('r', view.selectedPropId === prop.id ? '12' : '10');
    body.setAttribute('fill', propFill);
    body.setAttribute('stroke', view.selectedPropId === prop.id ? '#f8fafc' : propStroke);
    body.setAttribute('stroke-width', view.selectedPropId === prop.id ? '4' : '2');
    node.append(body);

    const label = setText(svgElement('text'), prop.name, 0, 31);
    label.setAttribute('fill', markFill);
    label.setAttribute('font-size', '11');
    label.setAttribute('text-anchor', 'middle');
    label.setAttribute('pointer-events', 'none');
    node.append(label);
    propsLayer.append(node);
  }

  if (view.ghosts.length > 0) {
    const defs = svgElement('defs');
    const marker = svgElement('marker');
    marker.setAttribute('id', 'ghost-arrowhead');
    marker.setAttribute('markerWidth', '8');
    marker.setAttribute('markerHeight', '8');
    marker.setAttribute('refX', '7');
    marker.setAttribute('refY', '4');
    marker.setAttribute('orient', 'auto');
    const arrow = svgElement('path');
    arrow.setAttribute('d', 'M 0 0 L 8 4 L 0 8 z');
    arrow.setAttribute('fill', '#facc15');
    marker.append(arrow);
    defs.append(marker);
    root.append(defs);

    const ghostsLayer = svgElement('g');
    ghostsLayer.setAttribute('data-layer', 'ghosts');
    root.append(ghostsLayer);

    const visibleGhosts = view.ghosts.flatMap((ghost) => {
      const fromMark = marksById.get(ghost.fromMarkId);
      const atMark = marksById.get(ghost.atMarkId);
      return fromMark && atMark ? [{ ghost, fromMark, atMark }] : [];
    });
    const markerPositions = correctionMarkerPositions(
      visibleGhosts.map(({ fromMark, atMark }) => ({
        x: (fromMark.position.x + atMark.position.x) / 2,
        y: (fromMark.position.y + atMark.position.y) / 2,
      })),
      width,
      depth,
    );

    for (const [ghostIndex, { ghost, fromMark, atMark }] of visibleGhosts.entries()) {
      const group = svgElement('g');
      group.setAttribute('data-ghost-prop', ghost.propId);
      group.setAttribute('aria-label', ghost.label);

      if (ghost.fromMarkId !== ghost.atMarkId) {
        const trail = svgElement('line');
        trail.setAttribute('x1', String(fromMark.position.x));
        trail.setAttribute('y1', String(fromMark.position.y));
        trail.setAttribute('x2', String(atMark.position.x));
        trail.setAttribute('y2', String(atMark.position.y));
        trail.setAttribute('stroke', '#facc15');
        trail.setAttribute('stroke-width', '3');
        trail.setAttribute('stroke-dasharray', '9 7');
        trail.setAttribute('marker-end', 'url(#ghost-arrowhead)');
        trail.setAttribute('pointer-events', 'none');
        group.append(trail);
      }

      const ghostNode = svgElement('g');
      ghostNode.setAttribute('transform', pointTransform(atMark.position.x, atMark.position.y));
      const body = svgElement('circle');
      body.setAttribute('r', '14');
      body.setAttribute('fill', propFill);
      body.setAttribute('opacity', '0.35');
      body.setAttribute('stroke', '#facc15');
      body.setAttribute('stroke-width', '3');
      body.setAttribute('stroke-dasharray', '4 4');
      body.setAttribute('pointer-events', 'none');
      ghostNode.append(body);
      group.append(ghostNode);

      const markerPosition = markerPositions[ghostIndex] ?? { x: width / 2, y: depth / 2 };
      const markerBadge = svgElement('g');
      markerBadge.setAttribute('transform', pointTransform(markerPosition.x, markerPosition.y));
      markerBadge.setAttribute('pointer-events', 'none');
      const badgeCircle = svgElement('circle');
      badgeCircle.setAttribute('r', '11');
      badgeCircle.setAttribute('fill', '#111827');
      badgeCircle.setAttribute('stroke', '#facc15');
      badgeCircle.setAttribute('stroke-width', '2');
      markerBadge.append(badgeCircle);
      const badgeText = setText(svgElement('text'), String(ghostIndex + 1), 0, 4);
      badgeText.setAttribute('fill', '#facc15');
      badgeText.setAttribute('font-size', '11');
      badgeText.setAttribute('font-weight', '700');
      badgeText.setAttribute('text-anchor', 'middle');
      markerBadge.append(badgeText);
      group.append(markerBadge);
      ghostsLayer.append(group);
    }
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
