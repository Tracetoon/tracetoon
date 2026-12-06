import { describe, expect, setDefaultTimeout, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { releaseHint } from '../src/commands/digest.ts';
import { applyBrief } from '../src/graph/briefRender.ts';
import { releaseSections, type ReleaseEvidence } from '../src/release/evidence.ts';
import { groupPrs } from '../src/release/groups.ts';
import type { ReleasedPr } from '../src/release/prs.ts';
import { git } from '../src/util/exec.ts';
import { makeRepo, tempDir } from './helpers.ts';

setDefaultTimeout(120_000);

const pr = (number: number, title: string, labels: string[] = [], summary = ''): ReleasedPr => ({
  number,
  title,
  labels,
  commit: `${number}`.padStart(40, 'a'),
  summary,
  source: 'gh',
});

function evidence(prs: ReleasedPr[]): ReleaseEvidence {
  return {
    schema: 'tracetoon.release/v1',
    range: { since: 'v1.0.0', method: 'tag', from: 'a'.repeat(40), to: 'b'.repeat(40), excluded: [] },
    prs,
    groups: groupPrs(prs),
    direct: [],
    warnings: [],
  };
}

const PRS = [
  pr(12, 'fix: stop a failing Windows test from hanging', ['bug']),
  pr(13, 'Add a --since flag', ['feature'], 'Lets a release start after any tag.'),
  pr(14, 'Tidy the README'),
];

const briefOf = (ev: ReleaseEvidence) => ({ sections: releaseSections(ev) }) as any;

describe('release brief sections', () => {
  test('RV1, one RP row per PR with its group, and groups listing their PRs', () => {
    const s = releaseSections(evidence(PRS));
    expect(s.map((x) => x.title)).toEqual(['release', 'releasedPrs', 'releaseGroups']);
    expect(s[0]!.rows[0]).toMatchObject({ ref: 'RV1', since: 'v1.0.0', prs: 3 });
    expect(s[1]!.rows.map((r) => [r.ref, r.group])).toEqual([
      ['RP12', 'RG2'],
      ['RP13', 'RG1'],
      ['RP14', 'RG3'],
    ]);
    expect(s[2]!.rows).toEqual([
      { ref: 'RG1', title: 'Features', prs: ['RP13'] },
      { ref: 'RG2', title: 'Fixes', prs: ['RP12'] },
      { ref: 'RG3', title: 'Other changes', prs: ['RP14'] },
    ]);
  });

  test('a large release keeps summaries only for notable PRs', () => {
    const many = Array.from({ length: 60 }, (_, i) => pr(100 + i, `Change ${i}`, [], `Summary ${i}.`));
    many[5] = pr(105, 'A feature', ['feature'], 'Feature summary.');
    const rows = releaseSections(evidence(many))[1]!.rows;
    expect(rows.find((r) => r.ref === 'RP105')!.summary).toBe('Feature summary.');
    expect(rows.filter((r) => r.summary).length).toBeLessThan(60);
  });
});

describe('release brief check', () => {
  const b = briefOf(evidence(PRS));

  test('every released PR must be cited, itself or through its group, and RV1 too', () => {
    const r = applyBrief('This release carries a new flag. [RP13]', b);
    expect(r.uncovered).toContain('RV1 (the release): say what it carries and since when');
    expect(r.uncovered.some((u) => u.startsWith('RP12'))).toBe(true);
    expect(r.uncovered.some((u) => u.startsWith('RP13'))).toBe(false);
    const all = applyBrief(
      [
        'This release carries three pull requests since v1.0.0. [RV1]',
        'A new flag lets a release start after any tag. [RP13]',
        'Two smaller fixes and tidy-ups are included. [RG2, RG3]',
      ].join('\n\n'),
      b,
    );
    expect(all.uncovered.filter((u) => /^R[PVG]/.test(u))).toEqual([]);
  });

  test('a released PR tag renders as its link', () => {
    const r = applyBrief('A new flag lets a release start after any tag. [RP13]', b);
    expect(r.text.trim()).toBe('A new flag lets a release start after any tag. (#13)');
    const g = applyBrief('Fixes and tidy-ups are included. [RG2]', b);
    expect(g.text.trim()).toBe('Fixes and tidy-ups are included.');
  });

  test("a result word from the PR's own title is not a run claim; elsewhere it still is", () => {
    const ok = applyBrief('A failing Windows test no longer hangs. [RP12]', b);
    expect(ok.validationClaims).toEqual([]);
    const other = applyBrief('All tests passed on every platform. [RP13]', b);
    expect(other.validationClaims.length).toBe(1);
  });

  test('an ordinary brief is checked as before', () => {
    const plain = applyBrief('This adds a flag. [CH1]', { sections: [] } as any);
    expect(plain.uncovered.filter((u) => u.startsWith('RV1'))).toEqual([]);
  });
});

describe('release hint', () => {
  test('a version-bump subject suggests a release run', () => {
    expect(releaseHint([{ subject: 'Prepare 1.0.0-rc.58' }], 'r1')).toContain('--kind release --run r1');
    expect(releaseHint([{ subject: 'Release v2.1.0' }], 'r1')).toBeDefined();
    expect(releaseHint([{ subject: 'Bump lodash from 4.17.20 to 4.17.21' }], 'r1')).toBeUndefined();
    expect(releaseHint([{ subject: 'Fix the parser' }], 'r1')).toBeUndefined();
  });
});

describe('prepare --kind release', () => {
  test('collects the PRs into the run and briefs the drafter with the release rules', () => {
    const r = makeRepo();
    const g = (...args: string[]) => {
      const out = git(r.root, args);
      if (!out.ok) throw new Error(`git ${args.join(' ')}: ${out.stderr}`);
      return out.stdout.trim();
    };
    r.commit('a.txt', '1', 'Start');
    g('tag', 'v1.0.0');
    r.commit('b.txt', '1', 'Add a --since flag (#13)');
    r.commit('c.txt', '1', 'Fix a hang (#12)');
    const main = g('rev-parse', '--abbrev-ref', 'HEAD');
    g('checkout', '-q', '-b', 'prepare-1.1.0');
    r.commit('VERSION', '1.1.0\n', 'Prepare 1.1.0');
    const scratch = tempDir('tracetoon-env-');
    const env = {
      ...process.env,
      CLAUDE_CONFIG_DIR: tempDir('tracetoon-claude-'),
      CODEX_HOME: tempDir('tracetoon-codex-'),
      ANTIGRAVITY_HOME: tempDir('tracetoon-gemini-'),
      GEMINI_HOME: tempDir('tracetoon-gemini-'),
      TRACETOON_CONFIG: join(scratch, 'config.json'),
    };
    const cli = resolve(import.meta.dir, '../src/cli.ts');
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [cli, ...args], { cwd: r.root, env, encoding: 'utf8', timeout: 100_000 });
    // Without --kind, prepare suggests a release run.
    const plain = run('prepare', '--json', '--offline', '--base', main);
    expect(plain.status).toBe(0);
    const first = JSON.parse(plain.stdout);
    expect(String(first.next ?? '')).toContain('--kind release');
    const p = run('prepare', '--json', '--offline', '--base', main, '--kind', 'release', '--run', first.run);
    expect(p.status).toBe(0);
    const out = JSON.parse(p.stdout);
    const ev = JSON.parse(readFileSync(join(out.runDir, 'release-evidence.json'), 'utf8'));
    expect(ev.range.since).toBe('v1.0.0');
    expect(ev.prs.map((x: { number: number }) => x.number)).toEqual([13, 12]);
    // The brief and the drafting rules: in the output, or in the drafter's packet when delegated.
    const told = out.drafter?.packet
      ? readFileSync(out.drafter.packet, 'utf8')
      : `${String(out.brief ?? '')}\n${String(out.next ?? '')}`;
    expect(told).toContain('RP13');
    expect(told).toContain('Drafting rules for a release PR');
    expect(String(out.next ?? '')).not.toContain('--kind release --run');
    // --kind pr turns it back into an ordinary run.
    const back = run('prepare', '--json', '--offline', '--base', main, '--kind', 'pr', '--run', first.run);
    expect(back.status).toBe(0);
    expect(existsSync(join(out.runDir, 'release-evidence.json'))).toBe(false);
  });
});

describe('release review packet', () => {
  test("every reviewer, lens or not, sees the released PRs it checks claims against", async () => {
    const { leanPacket } = await import('../src/commands/review.ts');
    const brief = releaseSections(evidence(PRS)) as any;
    for (const lens of [undefined, 'd'] as const) {
      const text = leanPacket({
        runId: 'r1',
        title: 'Release 1.1.0',
        body: 'A new flag lets a release start after any tag (#13).',
        patch: '',
        fingerprint: 'abc',
        brief,
        ...(lens ? { lens } : {}),
      }).text;
      expect(text).toContain('release RV1: 3 pull requests');
      expect(text).toContain('- RP13 [RG1]: "Add a --since flag" | summary: "Lets a release start after any tag."');
      expect(text).toContain('- RG2 Fixes: RP12');
    }
  });
});

describe('release layout by size', () => {
  const sized = (n: number) =>
    releaseSections(evidence(Array.from({ length: n }, (_, i) => pr(200 + i, `Change ${i}`))))[0]!.rows[0]!.note as string;
  test('three or fewer: one list; six or fewer: Highlights then one list; more: by group', () => {
    expect(sized(3)).toContain('no Highlights and no group headings');
    expect(sized(5)).toContain('Highlights, then one list of the other PRs with no group headings');
    expect(sized(9)).toContain('Highlights, then the other PRs by group; a highlighted PR is not listed again');
  });
});
