// Editor round trip. Each entry names its acceptance criterion in
// .kiro/specs/ghost-spike/requirements.md; packets 2, 3 and 8 turn them into
// tests against the sample show.
import { describe, it } from 'vitest';

describe('editor round trip', () => {
  it.todo('3.3 toShow(fromShow(show)) deep-equals the sample show');
  it.todo('9.1 serializeShow then parseShowJson returns a show equal to the original');
  it.todo('3.2 changing one move target changes that move and nothing else, and survives the round trip');
  it.todo('2.4 removing a mark that a preset or a move still uses is refused with a reason');
  it.todo('2.2 moving a mark changes its drawing position only, never a move or a preset');
  it.todo('3.1 nextId and add edits are deterministic: the same edits give the same show');
});
