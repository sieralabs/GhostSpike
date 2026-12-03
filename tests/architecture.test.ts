// Guardrails for the rules that must never erode: scoring by IDs only, a
// DOM-free core, one-way dependencies, nothing sent over the network, and no
// show text parsed as HTML. They read the source, so they run before any
// feature exists and fail the moment a change breaks a rule.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../', import.meta.url);
const MODULES = ['schema', 'editor', 'rehearsal', 'score', 'layout', 'scenery', 'stage', 'print', 'styles', 'audio'] as const;
type Module = (typeof MODULES)[number];
const CORE: readonly Module[] = ['schema', 'editor', 'rehearsal', 'score'];

/** Imports each module may use. Everything else is a layering violation. */
const ALLOWED_IMPORTS: Record<Module, readonly string[]> = {
  schema: [],
  editor: ['./schema'],
  rehearsal: ['./schema'],
  score: ['./schema'],
  layout: ['./schema', './score'],
  scenery: [],
  stage: ['./schema', './score', './layout', './scenery'],
  print: ['./schema', './score'],
  styles: [],
  audio: [],
};

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const srcFiles = readdirSync(new URL('src/', ROOT)).filter((file) => file.endsWith('.ts'));
const raw = (file: string) => readFileSync(new URL(file, ROOT), 'utf8');

/** Source with comments removed, so a contract may name what the code must not do. */
function code(file: string): string {
  return raw(file)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function importsOf(file: string): string[] {
  const pattern = /\bfrom\s+['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]/g;
  return [...code(file).matchAll(pattern)].map((match) => match[1] ?? match[2] ?? '');
}

function offenders(file: string, patterns: readonly RegExp[], source = code(file)): string[] {
  return patterns.filter((pattern) => pattern.test(source)).map((pattern) => `${file}: ${pattern}`);
}

describe('folder map', () => {
  it.each(MODULES)('src/%s.ts exists and opens with its contract', (name) => {
    const head = raw(`src/${name}.ts`).slice(0, 2000);
    expect(head.startsWith('/**')).toBe(true);
    expect(head).toContain('Contract:');
  });
});

describe('layering', () => {
  it.each(MODULES)('src/%s.ts imports only what its layer allows', (name) => {
    const extra = importsOf(`src/${name}.ts`).filter((path) => !ALLOWED_IMPORTS[name].includes(path));
    expect(extra).toEqual([]);
  });

  it('src has no package imports: the shipped app has zero runtime dependencies', () => {
    const bare = srcFiles.flatMap((file) =>
      importsOf(`src/${file}`)
        .filter((path) => !path.startsWith('./') && !path.startsWith('../fixtures/'))
        .map((path) => `src/${file}: ${path}`),
    );
    expect(bare).toEqual([]);
  });

  it('the core (schema, editor, rehearsal, score) never touches the DOM or storage', () => {
    const dom = /\b(document|window|navigator|localStorage|sessionStorage|indexedDB|HTMLElement|SVGElement|SVGSVGElement|Element|Document|Window)\b/;
    expect(CORE.flatMap((name) => offenders(`src/${name}.ts`, [dom]))).toEqual([]);
  });
});

describe('scoring by IDs, never by visual proximity', () => {
  const readsGeometry = [
    /\.position\b/,
    /\bposition\s*[,:}]/,
    /\[\s*['"]position['"]\s*\]/,
    /\.(x|y)\b/,
    /\b(hypot|sqrt)\b/,
    /\b(distance|nearest|closest|proximity)\w*/i,
    /\b(getBBox|getBoundingClientRect|elementFromPoint|elementsFromPoint|clientX|clientY|offsetX|offsetY|pageX|pageY)\b/,
  ];

  it.each(['score', 'rehearsal'] as const)('src/%s.ts never reads mark positions or measures distance', (name) => {
    expect(offenders(`src/${name}.ts`, readsGeometry)).toEqual([]);
  });

  it('src/stage.ts never resolves a mark from a screen point or snaps to one', () => {
    const pointToMark = [/\b(elementFromPoint|elementsFromPoint)\b/, /\bnearest\w*/i, /\bsnap\w*/i];
    expect(offenders('src/stage.ts', pointToMark)).toEqual([]);
  });
});

describe('local and safe', () => {
  it('nothing in src talks to a network or loads remote code', () => {
    const network = [
      /\bfetch\s*\(/,
      /\b(XMLHttpRequest|WebSocket|EventSource|RTCPeerConnection|sendBeacon|serviceWorker)\b/,
      /https?:\/\//,
    ];
    // The SVG namespace is an identifier that looks like a URL; nothing is fetched from it.
    const found = srcFiles.flatMap((file) =>
      offenders(`src/${file}`, network, code(`src/${file}`).replaceAll(SVG_NAMESPACE, '')),
    );
    expect(found).toEqual([]);
  });

  it('index.html loads nothing from another origin', () => {
    expect(raw('index.html')).not.toMatch(/(src|href)\s*=\s*["']?(https?:)?\/\//i);
  });

  it('show text is never parsed as HTML or evaluated as code', () => {
    const sinks = [
      /\.(innerHTML|outerHTML)\b/,
      /\binsertAdjacentHTML\b/,
      /\bdocument\.write/,
      /\bDOMParser\b/,
      /\bcreateContextualFragment\b/,
      /\beval\s*\(/,
      /\bnew\s+Function\s*\(/,
    ];
    expect(srcFiles.flatMap((file) => offenders(`src/${file}`, sinks))).toEqual([]);
  });
});
