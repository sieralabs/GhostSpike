// Page layout: a fixed header, a stage centred on the page, and nothing but
// the header pinned while the page scrolls.
import { describe, expect, it } from 'vitest';
import { APP_STYLES } from '../src/styles';

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(APP_STYLES);
  if (!match) throw new Error(`no rule for ${selector}`);
  return match[1] ?? '';
}

describe('page layout', () => {
  it('keeps the header pinned at the top with a solid background', () => {
    const header = rule('.editor-header');
    expect(header).toMatch(/position:\s*sticky/);
    expect(header).toMatch(/top:\s*0/);
    expect(header).toMatch(/background:\s*linear-gradient\(180deg,\s*#[0-9a-f]{6},\s*#[0-9a-f]{6}\)/);
  });

  it('pins nothing but the header', () => {
    expect(APP_STYLES.match(/position:\s*(sticky|fixed)/g)).toHaveLength(1);
  });

  it('centres the stage in a grid with equal side columns', () => {
    expect(rule('.editor-layout')).toMatch(/grid-template-columns:\s*var\(--side\)\s+minmax\(0,\s*1fr\)\s+var\(--side\)/);
    expect(rule('.stage-column')).toMatch(/grid-column:\s*2/);
    expect(rule('.panel')).toMatch(/grid-column:\s*3/);
  });

  it('sizes the stage to the viewport height under the header', () => {
    expect(rule('.stage-column')).toMatch(/100vh\s*-\s*var\(--chrome\)/);
    expect(rule('.stage-frame svg')).not.toMatch(/max-height/);
  });

  it('keeps a minimum stage width so short windows scroll instead of losing the stage', () => {
    expect(rule('.stage-column')).toMatch(/max\(20rem,\s*calc\(/);
  });

  it('reserves the scrollbar gutter on both edges and clips horizontal overflow', () => {
    expect(rule('html')).toMatch(/scrollbar-gutter:\s*stable both-edges/);
    expect(rule('body')).toMatch(/overflow-x:\s*clip/);
  });

  it('stacks the columns on narrow screens', () => {
    expect(APP_STYLES).toMatch(/max-width:\s*1100px\)\s*\{\s*\.editor-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
  });
});
