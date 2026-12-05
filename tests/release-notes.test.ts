import { describe, expect, test } from 'bun:test';
import { applyBrief } from '../src/graph/briefRender.ts';
import { contributors, releaseSections, type ReleaseEvidence } from '../src/release/evidence.ts';
import { groupPrs } from '../src/release/groups.ts';
import { releaseNotes } from '../src/release/notes.ts';
import { releaseRange } from '../src/release/boundary.ts';
import { releasedPrs, type ReleasedPr } from '../src/release/prs.ts';
import { git } from '../src/util/exec.ts';
import { makeRepo } from './helpers.ts';

const pr = (number: number, title: string, author?: string, extra: Partial<ReleasedPr> = {}): ReleasedPr => ({
  number,
  title,
  labels: [],
  commit: `${number}`.padStart(40, 'c'),
  summary: '',
  source: 'gh',
  ...(author ? { author } : {}),
  ...extra,
});

const PRS = [
  pr(12, 'fix: stop a hang', 'ana', { labels: ['bug'] }),
  pr(13, 'Add a --since flag', 'bo', { labels: ['feature'] }),
  pr(14, 'Bump lodash', 'dependabot[bot]', { labels: ['dependencies'] }),
  pr(15, 'An experiment', 'ana', { reverted: true }),
];
const input = { since: 'v1.0.0', prs: PRS, groups: groupPrs(PRS) };

describe('release notes', () => {
  test('github: grouped, by author, reverted PRs left out, bots not thanked', () => {
    const notes = releaseNotes(input, 'github');
    expect(notes).toContain('### Features\n\n- Add a --since flag (#13) by @bo');
    expect(notes).toContain('### Fixes\n\n- fix: stop a hang (#12) by @ana');
    expect(notes).not.toContain('#15');
    // In the order the notes list them; a bot authors its PR's line but isn't thanked.
    expect(notes).toContain('**Contributors:** @bo, @ana\n');
    expect(notes).toContain('- Bump lodash (#14) by @dependabot[bot]');
  });

  test('changelog: a version heading and no authors', () => {
    const notes = releaseNotes({ ...input, version: '1.1.0', date: '2026-12-05' }, 'changelog');
    expect(notes.split('\n')[0]).toBe('## 1.1.0 - 2026-12-05');
    expect(notes).toContain('- Add a --since flag (#13)');
    expect(notes).not.toContain('@');
  });

  test('reason: one paragraph naming each PR', () => {
    expect(releaseNotes(input, 'reason')).toBe(
      'The release carries 3 pull requests merged since v1.0.0: Add a --since flag (#13); fix: stop a hang (#12); Bump lodash (#14).',
    );
    expect(releaseNotes({ since: 'v1.0.0', prs: [], groups: [] }, 'reason')).toBe(
      'No pull requests were merged since v1.0.0.',
    );
  });
});

describe('contributors line', () => {
  const ev: ReleaseEvidence = {
    schema: 'tracetoon.release/v1',
    range: { since: 'v1.0.0', method: 'tag', from: 'a'.repeat(40), to: 'b'.repeat(40), excluded: [] },
    prs: PRS,
    groups: groupPrs(PRS),
    direct: [],
    warnings: [],
  };

  test('render writes the authors at the marker, as links without @', () => {
    const r = applyBrief(
      'This release carries four pull requests. [RV1]\n\n<!-- tracetoon:contributors -->',
      { sections: releaseSections(ev) } as any,
    );
    expect(r.text).toContain(
      '**Contributors:** [ana](https://github.com/ana), [bo](https://github.com/bo)',
    );
    expect(r.text).not.toContain('tracetoon:contributors');
  });

  test('bots and reverted-only authors are left out', () => {
    expect(contributors([{ author: 'renovate[bot]' }, { author: 'cy', reverted: true }, { author: 'ana' }])).toEqual(['ana']);
  });
});

test('a PR reverted later in the range is flagged', () => {
  const r = makeRepo();
  const g = (...args: string[]) => git(r.root, args).stdout.trim();
  r.commit('a.txt', '1', 'Start');
  g('tag', 'v1.0.0');
  const sha = r.commit('b.txt', '1', 'Try a cache (#20)');
  r.commit('b.txt', '', `Revert "Try a cache (#20)" (#21)\n\nThis reverts commit ${sha}.`);
  const out = releasedPrs(r.root, releaseRange(r.root, 'HEAD'), { offline: true });
  expect(out.prs.map((p) => [p.number, !!p.reverted])).toEqual([
    [20, true],
    [21, false],
  ]);
});
