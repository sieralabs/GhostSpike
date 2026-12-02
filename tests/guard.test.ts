// The commit guard enforces the repository's hard rules, so its matching is
// tested too. Secret-shaped strings are assembled at runtime and the name
// check runs on a stand-in digest, so this file itself passes the guard.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AGENT_NAME_DIGESTS, forbiddenPaths, isCommitOrPush, namedAgents, secretsIn } from '../scripts/guard';

const digest = (word: string) => createHash('sha256').update(word).digest('hex');

describe('commit guard', () => {
  it('acts on git commit and git push only', () => {
    expect(isCommitOrPush('git commit -m "Add fixture"')).toBe(true);
    expect(isCommitOrPush('cd repo && git -C . push origin main')).toBe(true);
    expect(isCommitOrPush('git status && npm test')).toBe(false);
    expect(isCommitOrPush('npm run commit-notes')).toBe(false);
  });

  it('refuses droplet-only and secret files', () => {
    const paths = ['RUNBOOK.md', 'docs/RUNBOOK.md', 'github-token', 'git-credential.sh', '.env', '.env.local', 'key.pem', 'id_ed25519'];
    expect(forbiddenPaths(paths)).toEqual(paths);
    expect(forbiddenPaths(['README.md', '.env.example', 'src/score.ts', 'docs/runbook-template.txt'])).toEqual([]);
  });

  it('spots credential-shaped text', () => {
    expect(secretsIn(`token=${'ghp_'}${'a'.repeat(36)}`)).toEqual(['GitHub token']);
    expect(secretsIn(`-----BEGIN ${'OPENSSH PRIVATE'} KEY-----`)).toEqual(['private key']);
    expect(secretsIn('mark ids: a, b, pt-sr; schemaVersion 1')).toEqual([]);
  });

  it('finds denied names whole, in compounds and in any case', () => {
    const denied = new Set([digest('phantom'), digest('spook-9.1')]);
    expect(namedAgents('Reviewed by Phantom.', denied)).toEqual(['phantom']);
    expect(namedAgents('model phantom-large-2', denied)).toEqual(['phantom']);
    expect(namedAgents('runs on SPOOK-9.1 today', denied)).toEqual(['spook-9.1']);
    expect(namedAgents('a phantasm is not a match', denied)).toEqual([]);
  });

  it('allows naming Kiro as the tool this entry was built with', () => {
    expect(AGENT_NAME_DIGESTS.size).toBe(17);
    expect(namedAgents('Built with Kiro: specs, steering and hooks in .kiro/')).toEqual([]);
  });
});
