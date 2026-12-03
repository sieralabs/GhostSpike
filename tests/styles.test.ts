// Page layout: a fixed header, a stage centred in the space left of the
// control panel, and a fixed viewport shell on wide screens so the stage
// never scrolls away (the panel scrolls on its own).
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

  it('centres the stage in the column left of the control panel', () => {
    expect(rule('.editor-layout')).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s+var\(--side\)/);
    expect(rule('.stage-column')).toMatch(/grid-column:\s*1/);
    expect(rule('.panel')).toMatch(/grid-column:\s*2/);
  });

  it('keeps the stage fully in view on wide screens and scrolls only the panel', () => {
    expect(rule('.editor-page')).toMatch(/height:\s*100vh/);
    expect(rule('.editor-page')).toMatch(/overflow:\s*hidden/);
    expect(rule('.editor-layout')).toMatch(/flex:\s*1/);
    expect(rule('.editor-layout')).toMatch(/min-height:\s*0/);
    expect(rule('.panel')).toMatch(/overflow-y:\s*auto/);
  });

  it('sizes the stage to the viewport height under the header', () => {
    expect(rule('.stage-column')).toMatch(/100vh\s*-\s*var\(--chrome\)/);
    expect(rule('.stage-frame svg')).not.toMatch(/max-height/);
  });

  it('keeps a minimum stage width so the stage never collapses on short windows', () => {
    expect(rule('.stage-column')).toMatch(/max\(20rem,\s*calc\(/);
  });

  it('reserves the scrollbar gutter on both edges and clips horizontal overflow', () => {
    expect(rule('html')).toMatch(/scrollbar-gutter:\s*stable both-edges/);
    expect(rule('body')).toMatch(/overflow-x:\s*clip/);
  });

  it('lets the stage column scroll instead of clipping when the stage cannot fit', () => {
    expect(rule('.stage-column')).toMatch(/overflow-y:\s*auto/);
    expect(rule('.stage-column')).toMatch(/justify-content:\s*safe center/);
    expect(rule('.stage-column > .status-bar, .stage-column > .stage-frame')).toMatch(/flex-shrink:\s*0/);
  });

  it('restores page scrolling on short windows so the stage is never clipped', () => {
    expect(APP_STYLES).toMatch(/max-height:\s*500px\)[\s\S]*?\.editor-page\s*\{[^}]*height:\s*auto/);
    expect(APP_STYLES).toMatch(/max-height:\s*500px\)[\s\S]*?\.panel\s*\{[^}]*overflow-y:\s*visible/);
  });

  it('stacks the columns on narrow screens and restores page scrolling', () => {
    expect(APP_STYLES).toMatch(/max-width:\s*1100px\)\s*\{\s*\.editor-layout\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
    expect(APP_STYLES).toMatch(/max-width:\s*1100px\)[\s\S]*?\.editor-page\s*\{[^}]*height:\s*auto/);
    expect(APP_STYLES).toMatch(/max-width:\s*1100px\)[\s\S]*?\.panel\s*\{[^}]*overflow-y:\s*visible/);
  });

  it('keeps the Rehearsal card open but compact, tighter than a plain card', () => {
    expect(rule('.rehearsal-card')).toMatch(/padding:\s*0\.6rem 0\.7rem 0\.65rem/);
    expect(rule('.rehearsal-card')).toMatch(/gap:\s*0\.45rem/);
    expect(rule('.rehearsal-card .rehearsal-actions button')).toMatch(/min-height:\s*1\.9rem/);
    expect(rule('.card')).toMatch(/padding:\s*0\.95rem 1rem 1rem/);
  });

  it('collapses the other sidebar cards into an accordion, closed by default', () => {
    expect(rule('.card-toggle')).toMatch(/background:\s*none/);
    expect(rule('.card-toggle')).toMatch(/border:\s*0/);
    expect(rule('.card-toggle')).toMatch(/cursor:\s*pointer/);
    expect(rule('.card-toggle')).toMatch(/font-family:\s*var\(--display\)/);
    expect(rule('.card-body')).toMatch(/display:\s*flex/);
    expect(rule('.card-body[hidden]')).toMatch(/display:\s*none/);
  });
});
