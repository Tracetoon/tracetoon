import { afterEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { NoReleaseBoundary, releaseRange, versionTags } from '../src/release/boundary.ts';
import { groupOf, groupPrs } from '../src/release/groups.ts';
import { prSummary, releasedPrs, subjectPr, type ReleasedPr } from '../src/release/prs.ts';
import { git } from '../src/util/exec.ts';
import { makeRepo } from './helpers.ts';

const FAKE_GH = join(import.meta.dir, 'fake-gh.ts');
const saved = { ...process.env };
afterEach(() => {
  for (const k of ['TRACETOON_GH_SCRIPT', 'FAKE_GH_MERGED_PRS', 'FAKE_GH_COMMIT_PULLS'])
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
});

function repo() {
  const r = makeRepo();
  const g = (...args: string[]) => {
    const out = git(r.root, args);
    if (!out.ok) throw new Error(`git ${args.join(' ')}: ${out.stderr}`);
    return out.stdout.trim();
  };
  return { ...r, g };
}

describe('release range', () => {
  test('from an ancestor tag: the base branch commits since it', () => {
    const r = repo();
    r.commit('a.txt', '1', 'Start');
    r.g('tag', 'v1.0.0');
    r.commit('b.txt', '1', 'Fix the parser (#2)');
    r.commit('c.txt', '1', 'Add a flag (#3)');
    const range = releaseRange(r.root, 'HEAD');
    expect(range.since).toBe('v1.0.0');
    expect(range.method).toBe('tag');
    expect(range.excluded).toEqual([]);
    const prs = releasedPrs(r.root, range, { offline: true });
    expect(prs.prs.map((p) => [p.number, p.title, p.source])).toEqual([
      [2, 'Fix the parser', 'git'],
      [3, 'Add a flag', 'git'],
    ]);
  });

  test('a tag on a squash-merged prep branch: counted from where the branch left, its own PR left out', () => {
    const r = repo();
    r.commit('a.txt', '1', 'Start');
    const main = r.g('rev-parse', '--abbrev-ref', 'HEAD');
    r.g('checkout', '-q', '-b', 'prepare');
    r.commit('package.json', '{"version":"1.1.0"}', 'Prepare 1.1.0');
    r.commit('promotion.json', '{}', 'Record the 1.1.0 release promotion');
    r.g('tag', 'v1.1.0');
    r.g('checkout', '-q', main);
    r.commit('package.json', '{"version":"1.1.0"}', 'Prepare 1.1.0 (#5)');
    r.commit('d.txt', '1', 'Speed up search (#6)');
    r.commit('e.txt', '1', 'Tidy a comment');
    const range = releaseRange(r.root, 'HEAD');
    expect(range.since).toBe('v1.1.0');
    expect(range.method).toBe('tag-off-branch');
    expect(range.excluded.map((c) => c.subject)).toEqual(['Prepare 1.1.0 (#5)']);
    const prs = releasedPrs(r.root, range, { offline: true });
    expect(prs.prs.map((p) => p.number)).toEqual([6]);
    expect(prs.direct.map((c) => c.subject)).toEqual(['Tidy a comment']);
  });

  test('tags sort by version (rc.10 after rc.9) and slash tags are ignored', () => {
    const r = repo();
    r.commit('a.txt', '1', 'One');
    r.g('tag', 'v1.0.0-rc.10');
    r.commit('a.txt', '2', 'Two');
    r.g('tag', 'v1.0.0-rc.9');
    r.g('tag', 'plugins/v9.9.9');
    r.commit('a.txt', '3', 'Three (#4)');
    expect(versionTags(r.root).map((t) => t.tag)).toEqual(['v1.0.0-rc.10', 'v1.0.0-rc.9']);
    // The newest version is rc.10 even though rc.9 was tagged later.
    expect(releaseRange(r.root, 'HEAD').since).toBe('v1.0.0-rc.10');
  });

  test('--since takes a commit; no tag at all asks for one', () => {
    const r = repo();
    const start = r.commit('a.txt', '1', 'One');
    r.commit('a.txt', '2', 'Two (#9)');
    const range = releaseRange(r.root, 'HEAD', { since: start });
    expect(range.method).toBe('given');
    expect(releasedPrs(r.root, range, { offline: true }).prs.map((p) => p.number)).toEqual([9]);
    expect(() => releaseRange(r.root, 'HEAD')).toThrow(NoReleaseBoundary);
  });
});

describe('released PRs from GitHub', () => {
  test('matched by merge commit, by number and by a per-commit lookup; descriptions kept as data', () => {
    const r = repo();
    r.commit('a.txt', '1', 'Start');
    r.g('tag', 'v2.0.0');
    const fix = r.commit('b.txt', '1', 'Fix the parser (#2)');
    r.commit('c.txt', '1', 'Merge pull request #3 from acme/flag\n\nAdd a flag');
    const direct = r.commit('d.txt', '1', 'Rename the config key');
    process.env.TRACETOON_GH_SCRIPT = FAKE_GH;
    process.env.FAKE_GH_MERGED_PRS = JSON.stringify([
      {
        number: 2,
        title: 'Fix the parser',
        body: '<!-- tracetoon:start -->\nThe parser dropped trailing commas, @octocat noticed. [CH1]\n\n<p><img src="x.png"></p>\n<!-- tracetoon:end -->',
        author: { login: 'ana' },
        labels: [{ name: 'bug' }],
        mergeCommit: { oid: fix },
        url: 'https://github.com/acme/demo/pull/2',
      },
      { number: 3, title: 'feat: add a flag', body: 'Adds `--flag`.', author: { login: 'bo' }, labels: [] },
      { number: 99, title: 'Not in this release', body: '', labels: [], mergeCommit: { oid: 'f'.repeat(40) } },
    ]);
    process.env.FAKE_GH_COMMIT_PULLS = JSON.stringify({
      [direct]: [
        {
          number: 4,
          title: 'Rename the config key',
          body: 'BREAKING CHANGE: `colour` is now `color`.',
          user: { login: 'cy' },
          labels: [],
          merge_commit_sha: direct,
          html_url: 'https://github.com/acme/demo/pull/4',
        },
      ],
    });
    const range = releaseRange(r.root, 'HEAD');
    const out = releasedPrs(r.root, range, { repo: 'acme/demo' });
    expect(out.prs.map((p) => [p.number, p.author, p.source])).toEqual([
      [2, 'ana', 'gh'],
      [3, 'bo', 'gh'],
      [4, 'cy', 'gh'],
    ]);
    expect(out.direct).toEqual([]);
    const two = out.prs[0]!;
    // Mentions are defused (a zero-width space after the @), so quoting can't ping anyone.
    expect(two.summary).toBe('The parser dropped trailing commas, @​octocat noticed.');
    expect(two.summary).not.toContain('[CH1]');
    expect(two.summary).not.toContain('<');
    expect(groupPrs(out.prs).map((g) => [g.id, g.prs])).toEqual([
      ['breaking', [4]],
      ['features', [3]],
      ['fixes', [2]],
    ]);
  });
});

describe('helpers', () => {
  test('subject PR numbers', () => {
    expect(subjectPr('Fix it (#12)')).toBe(12);
    expect(subjectPr('Merge pull request #7 from a/b')).toBe(7);
    expect(subjectPr('Fix issue #12 in the parser')).toBeUndefined();
  });

  test('summaries: first paragraph, clipped, no markup', () => {
    expect(prSummary('## Why\n\nBecause it broke.\n\nMore.')).toBe('Because it broke.');
    expect(prSummary(`${'word '.repeat(100)}`).length).toBeLessThanOrEqual(300);
    expect(prSummary(undefined)).toBe('');
  });

  test('groups: labels, then conventional prefixes, then other', () => {
    const pr = (title: string, labels: string[] = []): ReleasedPr => ({
      number: 1, title, labels, commit: 'x', summary: '', source: 'gh',
    });
    expect(groupOf(pr('anything', ['documentation']))).toBe('docs');
    expect(groupOf(pr('fix(cli)!: drop --old'))).toBe('breaking');
    expect(groupOf(pr('chore: bump'))).toBe('maintenance');
    expect(groupOf(pr('Make it faster'))).toBe('other');
  });
});
