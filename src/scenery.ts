/**
 * scenery.ts: the theatre around the ground plan, drawn in SVG.
 *
 * Contract:
 * - renderScenery(options) returns one decorative group: proscenium
 *   curtains, valance, wood floor, wings, footlights, vignette, spotlight
 *   sweep, dust in the light and the light-change fades. It also holds the
 *   shared <defs> (gradients, glow filters, the trail arrowhead) that
 *   stage.ts refers to by ID.
 * - Decoration never answers anything and never takes input: every piece is
 *   aria-hidden and ignores the pointer, except the floor rectangles, which
 *   carry data-stage-background so an editor click on empty floor adds a
 *   mark, and one catcher behind the frame, so a click on the curtains
 *   does nothing.
 * - The scenery is a pure function of the stage size, the title, the lights
 *   and the display mode. sceneryKey() names that input, so stage.ts can
 *   keep the group (and its running animations) across redraws.
 * - Bright mode and reduced motion only remove effects: bright mode drops
 *   dust, sweep, vignette and fades; reduced motion drops every animation.
 * - ghostFigure() draws the translucent sheet ghost used on correction
 *   marks. Imports nothing.
 */

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

export const STAGE_MARGIN = { side: 52, top: 84, bottom: 56 } as const;

export interface SceneryOptions {
  readonly width: number;
  readonly depth: number;
  readonly wing: number;
  readonly title: string;
  readonly lights: 'up' | 'blackout';
  readonly bright: boolean;
  readonly reducedMotion: boolean;
}

type Attributes = Readonly<Record<string, string | number>>;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Attributes = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NAMESPACE, tag) as SVGElementTagNameMap[K];
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

function stops(gradient: SVGElement, entries: ReadonlyArray<readonly [string, string, number?]>): void {
  for (const [offset, color, opacity] of entries) {
    gradient.append(svg('stop', { offset, 'stop-color': color, 'stop-opacity': opacity ?? 1 }));
  }
}

export function stageViewBox(width: number, depth: number): string {
  const { side, top, bottom } = STAGE_MARGIN;
  return `${-side} ${-top} ${width + side * 2} ${depth + top + bottom}`;
}

export function sceneryKey(options: SceneryOptions): string {
  const { width, depth, wing, title, lights, bright, reducedMotion } = options;
  return JSON.stringify([width, depth, wing, title, lights, bright, reducedMotion]);
}

/** A small deterministic generator, so dust lands in the same places on every draw. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function definitions(options: SceneryOptions): SVGDefsElement {
  const defs = svg('defs');

  const velvet = svg('linearGradient', { id: 'gs-velvet', x1: 0, y1: 0, x2: 1, y2: 0, spreadMethod: 'repeat', gradientUnits: 'userSpaceOnUse' });
  velvet.setAttribute('x2', '34');
  stops(velvet, [
    ['0', '#3a0610'],
    ['0.45', '#8e1a2c'],
    ['0.6', '#a8243a'],
    ['1', '#3a0610'],
  ]);
  const velvetShade = svg('linearGradient', { id: 'gs-velvet-shade', x1: 0, y1: 0, x2: 0, y2: 1 });
  stops(velvetShade, [
    ['0', '#000', 0.55],
    ['0.35', '#000', 0],
    ['1', '#000', 0.5],
  ]);

  const planks = svg('pattern', { id: 'gs-planks', width: 360, height: 56, patternUnits: 'userSpaceOnUse' });
  const blackout = options.lights === 'blackout';
  const plankBase = blackout ? (options.bright ? '#f4f0df' : '#07080d') : '#3a2618';
  const plankLine = blackout ? (options.bright ? '#d8d0b4' : '#10131c') : '#24160d';
  const plankSheen = blackout ? (options.bright ? '#fbf8ec' : '#0b0d14') : '#4a3220';
  planks.append(
    svg('rect', { width: 360, height: 56, fill: plankBase }),
    svg('rect', { y: 3, width: 360, height: 7, fill: plankSheen, opacity: 0.45 }),
    svg('rect', { y: 31, width: 360, height: 7, fill: plankSheen, opacity: 0.3 }),
    svg('line', { x1: 0, y1: 27.5, x2: 360, y2: 27.5, stroke: plankLine, 'stroke-width': 1.2 }),
    svg('line', { x1: 0, y1: 55.5, x2: 360, y2: 55.5, stroke: plankLine, 'stroke-width': 1.2 }),
    svg('line', { x1: 110, y1: 0, x2: 110, y2: 28, stroke: plankLine, 'stroke-width': 1.2 }),
    svg('line', { x1: 290, y1: 28, x2: 290, y2: 56, stroke: plankLine, 'stroke-width': 1.2 }),
  );

  const warmWash = svg('radialGradient', { id: 'gs-warm-wash', cx: 0.5, cy: 1.05, r: 0.75 });
  stops(warmWash, [
    ['0', '#ffcf7a', 0.38],
    ['0.55', '#ff9b4a', 0.1],
    ['1', '#ff9b4a', 0],
  ]);
  const moonWash = svg('radialGradient', { id: 'gs-moon-wash', cx: 0.5, cy: 0.15, r: 0.8 });
  stops(moonWash, [
    ['0', '#5a7bd8', 0.16],
    ['1', '#5a7bd8', 0],
  ]);
  const cyc = svg('linearGradient', { id: 'gs-cyc', x1: 0, y1: 0, x2: 0, y2: 1 });
  stops(cyc, [
    ['0', '#1c2a55', 0.85],
    ['1', '#1c2a55', 0],
  ]);
  const vignette = svg('radialGradient', { id: 'gs-vignette', cx: 0.5, cy: 0.52, r: 0.72 });
  stops(vignette, [
    ['0.55', '#000', 0],
    ['1', '#000', 0.62],
  ]);
  const beam = svg('linearGradient', { id: 'gs-beam', x1: 0, y1: 0, x2: 0, y2: 1 });
  stops(beam, [
    ['0', '#fff3d1', 0.22],
    ['1', '#fff3d1', 0.03],
  ]);
  const pool = svg('radialGradient', { id: 'gs-pool' });
  stops(pool, [
    ['0', '#fff3d1', 0.16],
    ['1', '#fff3d1', 0],
  ]);
  const lamp = svg('radialGradient', { id: 'gs-lamp' });
  stops(lamp, [
    ['0', '#fff6d8', 1],
    ['0.35', '#ffc46b', 0.75],
    ['1', '#ff9b4a', 0],
  ]);
  const halo = svg('radialGradient', { id: 'gs-ghost-halo' });
  stops(halo, [
    ['0', '#c8f6ff', 0.55],
    ['0.6', '#8fe9ff', 0.16],
    ['1', '#8fe9ff', 0],
  ]);

  const glow = svg('filter', { id: 'gs-glow', x: '-60%', y: '-60%', width: '220%', height: '220%' });
  glow.append(svg('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 3.2, result: 'blur' }));
  const merge = svg('feMerge');
  merge.append(svg('feMergeNode', { in: 'blur' }), svg('feMergeNode', { in: 'SourceGraphic' }));
  glow.append(merge);

  const soft = svg('filter', { id: 'gs-soft', x: '-30%', y: '-10%', width: '160%', height: '120%' });
  soft.append(svg('feGaussianBlur', { stdDeviation: 16 }));

  const arrow = svg('marker', { id: 'ghost-arrowhead', markerWidth: 9, markerHeight: 9, refX: 7, refY: 4.5, orient: 'auto' });
  arrow.append(svg('path', { d: 'M 0 0 L 9 4.5 L 0 9 z', fill: '#8fe9ff' }));

  const clip = svg('clipPath', { id: 'gs-stage-clip' });
  clip.append(svg('rect', { x: 0, y: 0, width: options.width, height: options.depth }));

  defs.append(velvet, velvetShade, planks, warmWash, moonWash, cyc, vignette, beam, pool, lamp, halo, glow, soft, arrow, clip);
  return defs;
}

function scallopPath(left: number, right: number, top: number, bottom: number, swag: number): string {
  const count = Math.max(3, Math.round((right - left) / 150));
  const step = (right - left) / count;
  let path = `M ${left} ${top} L ${right} ${top} L ${right} ${bottom}`;
  for (let index = count; index > 0; index -= 1) {
    const end = left + step * (index - 1);
    const middle = end + step / 2;
    path += ` Q ${middle} ${bottom + swag} ${end} ${bottom}`;
  }
  return `${path} Z`;
}

function curtains(options: SceneryOptions, group: SVGGElement): void {
  const { width, depth, wing } = options;
  const { side, top, bottom } = STAGE_MARGIN;
  const full = depth + top + bottom;
  for (const x of [-side, width]) {
    group.append(
      svg('rect', { x, y: -top, width: side, height: full, fill: 'url(#gs-velvet)' }),
      svg('rect', { x, y: -top, width: side, height: full, fill: 'url(#gs-velvet-shade)' }),
    );
  }
  // Legs: narrow masking drapes where each wing meets the playing area.
  for (const x of [wing - 16, width - wing]) {
    group.append(
      svg('rect', { x, y: 0, width: 16, height: depth, fill: 'url(#gs-velvet)', opacity: 0.85 }),
      svg('rect', { x, y: 0, width: 16, height: depth, fill: 'url(#gs-velvet-shade)' }),
    );
  }
  const valance = svg('path', { d: scallopPath(-side, width + side, -top, -26, 22), fill: 'url(#gs-velvet)' });
  const valanceShade = svg('path', { d: scallopPath(-side, width + side, -top, -26, 22), fill: 'url(#gs-velvet-shade)' });
  const trim = svg('line', { x1: -side, y1: -top + 6, x2: width + side, y2: -top + 6, stroke: '#e8b15a', 'stroke-width': 3, opacity: 0.85 });
  group.append(valance, valanceShade, trim);

  const maxChars = Math.max(8, Math.floor(width / 15));
  const title = options.title.length > maxChars ? `${options.title.slice(0, maxChars - 1)}…` : options.title;
  const titleText = svg('text', {
    x: width / 2,
    y: -top + 40,
    'text-anchor': 'middle',
    class: 'gs-valance-title',
    fill: '#f3d79a',
  });
  titleText.textContent = title;
  group.append(titleText);
}

function floor(options: SceneryOptions, group: SVGGElement): void {
  const { width, depth, wing } = options;
  const blackout = options.lights === 'blackout';
  const wingFill = blackout ? (options.bright ? '#ddd6bd' : '#05060a') : '#140d14';
  group.append(
    svg('rect', { x: 0, y: 0, width, height: depth, fill: wingFill, 'data-stage-background': 'true' }),
    svg('rect', {
      x: wing,
      y: 0,
      width: Math.max(0, width - wing * 2),
      height: depth,
      fill: 'url(#gs-planks)',
      'data-stage-background': 'true',
    }),
  );
  const washes = svg('g', { 'pointer-events': 'none', 'clip-path': 'url(#gs-stage-clip)' });
  const playWidth = Math.max(0, width - wing * 2);
  if (!blackout) {
    washes.append(
      svg('rect', { x: wing, y: 0, width: playWidth, height: 70, fill: 'url(#gs-cyc)' }),
      svg('rect', { x: wing, y: 0, width: playWidth, height: depth, fill: 'url(#gs-warm-wash)' }),
    );
  } else if (!options.bright) {
    washes.append(svg('rect', { x: wing, y: 0, width: playWidth, height: depth, fill: 'url(#gs-moon-wash)' }));
  }
  // Prop tables in the wings: a darker work surface behind the offstage marks.
  const tableFill = blackout ? (options.bright ? '#cfc6a8' : '#0b0c12') : '#1f141b';
  for (const x of [wing * 0.12, width - wing * 0.88]) {
    washes.append(svg('rect', { x, y: depth * 0.36, width: wing * 0.76, height: depth * 0.28, rx: 8, fill: tableFill, opacity: 0.9 }));
  }
  const edge = blackout ? (options.bright ? '#1f2933' : '#2a3350') : '#e8b15a';
  washes.append(svg('rect', { x: wing, y: 0, width: playWidth, height: depth, fill: 'none', stroke: edge, 'stroke-width': 2, opacity: 0.55 }));
  group.append(washes);
}

function footlights(options: SceneryOptions, group: SVGGElement): void {
  const { width, depth, wing } = options;
  const lit = options.lights === 'up';
  const apron = svg('g', { 'pointer-events': 'none' });
  apron.append(
    svg('rect', { x: -STAGE_MARGIN.side, y: depth, width: width + STAGE_MARGIN.side * 2, height: 16, fill: options.bright && !lit ? '#bfb593' : '#1a0f0a' }),
    svg('line', { x1: -STAGE_MARGIN.side, y1: depth + 1, x2: width + STAGE_MARGIN.side, y2: depth + 1, stroke: '#e8b15a', 'stroke-width': 2, opacity: 0.7 }),
    svg('rect', { x: -STAGE_MARGIN.side, y: depth + 16, width: width + STAGE_MARGIN.side * 2, height: STAGE_MARGIN.bottom - 16, fill: '#07050a' }),
  );
  const count = Math.max(6, Math.round((width - wing * 2) / 70));
  const step = (width - wing * 2) / count;
  for (let index = 0; index < count; index += 1) {
    const x = wing + step * (index + 0.5);
    const lamp = svg('g', { class: lit ? 'gs-lamp gs-lamp-lit' : 'gs-lamp' });
    if (lit) lamp.append(svg('circle', { cx: x, cy: depth + 8, r: 26, fill: 'url(#gs-lamp)', opacity: 0.75 }));
    lamp.append(
      svg('ellipse', { cx: x, cy: depth + 9, rx: 9, ry: 4, fill: lit ? '#fff1c9' : '#3a2a18' }),
      svg('path', { d: `M ${x - 14} ${depth + 13} Q ${x} ${depth + 2} ${x + 14} ${depth + 13} Z`, fill: '#0d0806' }),
    );
    if (lit && !options.reducedMotion && !options.bright) lamp.style.animationDelay = `${(index % 5) * -0.7}s`;
    apron.append(lamp);
  }
  group.append(apron);
}

function lightEffects(options: SceneryOptions, group: SVGGElement): void {
  const { width, depth, wing } = options;
  const lit = options.lights === 'up';
  const effects = svg('g', { 'pointer-events': 'none' });

  if (!options.bright) effects.append(svg('rect', { x: -STAGE_MARGIN.side, y: -STAGE_MARGIN.top, width: width + STAGE_MARGIN.side * 2, height: depth + STAGE_MARGIN.top + STAGE_MARGIN.bottom, fill: 'url(#gs-vignette)' }));

  if (lit && !options.bright) {
    const sweep = svg('g', { 'clip-path': 'url(#gs-stage-clip)' });
    const beam = svg('g', { class: options.reducedMotion ? 'gs-beam' : 'gs-beam gs-beam-sweep' });
    const cx = width / 2;
    beam.append(
      svg('path', { d: `M ${cx - 30} 0 L ${cx - 170} ${depth} L ${cx + 170} ${depth} L ${cx + 30} 0 Z`, fill: 'url(#gs-beam)', filter: 'url(#gs-soft)' }),
      svg('ellipse', { cx, cy: depth * 0.72, rx: 190, ry: 90, fill: 'url(#gs-pool)' }),
    );
    sweep.append(beam);
    effects.append(sweep);

    if (!options.reducedMotion) {
      const dust = svg('g', { class: 'gs-dust', 'clip-path': 'url(#gs-stage-clip)' });
      const random = seeded(width * 7 + depth);
      for (let index = 0; index < 34; index += 1) {
        const mote = svg('circle', {
          cx: (wing + random() * (width - wing * 2)).toFixed(1),
          cy: (random() * depth).toFixed(1),
          r: (0.8 + random() * 1.8).toFixed(2),
          fill: '#fff1c9',
          class: 'gs-mote',
        });
        mote.style.animationDuration = `${(9 + random() * 10).toFixed(1)}s`;
        mote.style.animationDelay = `${(-random() * 18).toFixed(1)}s`;
        dust.append(mote);
      }
      effects.append(dust);
    }
  }

  // A one-shot fade that plays when the lights change: the stage dims into a
  // blackout, or comes back up. Skipped in bright mode and reduced motion.
  if (!options.bright && !options.reducedMotion) {
    effects.append(
      svg('rect', {
        x: 0,
        y: 0,
        width,
        height: depth,
        fill: lit ? '#000' : '#3a2618',
        class: lit ? 'gs-fade gs-fade-up' : 'gs-fade gs-fade-down',
      }),
    );
  }
  group.append(effects);
}

/** Everything behind the marks, props and ghosts. */
export function renderScenery(options: SceneryOptions): SVGGElement {
  const group = svg('g', { 'data-layer': 'scenery', 'aria-hidden': 'true', 'data-scenery-key': sceneryKey(options) });
  group.append(definitions(options));
  const { side, top, bottom } = STAGE_MARGIN;
  // Catches clicks on the frame so they never reach the editor's add-mark handler.
  group.append(svg('rect', { x: -side, y: -top, width: options.width + side * 2, height: options.depth + top + bottom, fill: '#07050a' }));
  const decor = svg('g', { 'pointer-events': 'none' });
  floor(options, group);
  curtains(options, decor);
  footlights(options, decor);
  group.append(decor);
  lightEffects(options, group);
  return group;
}

/** A translucent sheet ghost, about 40 by 54 units, centred on (0, 0). */
export function ghostFigure(): SVGGElement {
  const figure = svg('g', { class: 'gs-ghost-figure', 'pointer-events': 'none', transform: 'scale(1.3)' });
  figure.append(
    svg('ellipse', { cx: 0, cy: 24, rx: 13, ry: 3.5, fill: '#8fe9ff', opacity: 0.28 }),
    svg('ellipse', { cx: 0, cy: 0, rx: 30, ry: 32, fill: 'url(#gs-ghost-halo)' }),
  );
  const body = svg('g', { filter: 'url(#gs-glow)' });
  body.append(
    svg('path', {
      d: 'M -15 18 L -15 -4 C -15 -15 -8 -21 0 -21 C 8 -21 15 -15 15 -4 L 15 18 Q 12.5 13 10 18 Q 7.5 23 5 18 Q 2.5 13 0 18 Q -2.5 23 -5 18 Q -7.5 13 -10 18 Q -12.5 23 -15 18 Z',
      fill: '#e6fbff',
      'fill-opacity': 0.72,
      stroke: '#8fe9ff',
      'stroke-width': 1.5,
    }),
    svg('path', { d: 'M -15 2 Q -21 6 -19 12', fill: 'none', stroke: '#e6fbff', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.7 }),
    svg('path', { d: 'M 15 2 Q 21 6 19 12', fill: 'none', stroke: '#e6fbff', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.7 }),
  );
  figure.append(
    body,
    svg('ellipse', { cx: -5.5, cy: -7, rx: 2.6, ry: 3.6, fill: '#1b1030' }),
    svg('ellipse', { cx: 5.5, cy: -7, rx: 2.6, ry: 3.6, fill: '#1b1030' }),
    svg('ellipse', { cx: 0, cy: 2.5, rx: 2.4, ry: 3.2, fill: '#1b1030', opacity: 0.85 }),
  );
  return figure;
}
