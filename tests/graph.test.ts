import { describe, expect, setDefaultTimeout, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { reviewInput } from '../src/contribution/review.ts';
import { graphNext } from '../src/commands/digest.ts';
import type { ComicExpectation } from '../src/comic/expectation.ts';
import { coordinatorNext } from '../src/workflow/drafter.ts';
import { compactDigest, type Run, type TraceDigest } from '../src/digest/build.ts';
import { checkClaims, type ClaimInput } from '../src/digest/claims.ts';
import {
  commitSentences,
  conditionFacts,
  definedSymbol,
  patchHunks,
  testTitles,
  valuePairs,
} from '../src/graph/build.ts';
import { toToon } from '../src/graph/toon.ts';
import { deriveFromGraphJson } from '../src/graph/derive.ts';
import { GraphEngine, graphEngineAvailable, withGraph } from '../src/graph/engine.ts';
import { GRAPH_SCHEMA, type EvidenceGraph } from '../src/graph/model.ts';
import {
  behaviorOf,
  briefParts,
  addedFact,
  planText,
  requestText,
  describedHunks,
  findQuery,
  listsSeveral,
} from '../src/graph/queries.ts';
import { applyBrief, shownCommand, validationSection } from '../src/graph/briefRender.ts';
import { git } from '../src/util/exec.ts';
import { ClaudeLog, makeRepo, tempDir } from './helpers.ts';

const CLI = process.env.TRACETOON_TEST_CLI ?? resolve(import.meta.dir, '../src/cli.ts');
/** The source, the bundle (TRACETOON_TEST_CLI) or a compiled binary (TRACETOON_TEST_BINARY). */
const PROGRAM = process.env.TRACETOON_TEST_BINARY
  ? [process.env.TRACETOON_TEST_BINARY]
  : [process.execPath, CLI];
setDefaultTimeout(60_000);
/** A single tracetoon command in these tests takes seconds. */
const SPAWN_LIMIT_MS = 60_000;

function setup() {
  const claudeHome = tempDir('tracetoon-claude-');
  const scratch = tempDir('tracetoon-env-');
  const env = {
    ...process.env,
    CLAUDE_CONFIG_DIR: claudeHome,
    CODEX_HOME: tempDir('tracetoon-codex-'),
    ANTIGRAVITY_HOME: tempDir('tracetoon-gemini-'),
    GEMINI_HOME: tempDir('tracetoon-gemini-'),
    TRACETOON_CONFIG: join(scratch, 'config.json'),
  };
  const cli = (cwd: string, ...args: string[]) => {
    const spawn = () =>
      spawnSync(PROGRAM[0]!, [...PROGRAM.slice(1), ...args], {
        cwd,
        env,
        encoding: 'utf8',
        windowsHide: true,
        // One command takes seconds. A synchronous spawn can't be interrupted by the
        // test timeout, so a stalled child once held a whole test for three minutes.
        timeout: SPAWN_LIMIT_MS,
        killSignal: 'SIGKILL',
      });
    let r = spawn();
    const stalled = (x: typeof r) => (x.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
    if (stalled(r)) {
      const what = `tracetoon ${args.join(' ')}`;
      // The compiled Windows binary is where a child has stalled, rarely and once per run. Retry it
      // once, loudly, so CI isn't lost to it; any other runtime fails at once, naming the command.
      if (!(process.platform === 'win32' && process.env.TRACETOON_TEST_BINARY))
        throw new Error(`${what} stalled for ${SPAWN_LIMIT_MS / 1000}s\n${String(r.stderr ?? '').slice(-600)}`);
      console.warn(`WARNING: "${what}" stalled for ${SPAWN_LIMIT_MS / 1000}s on the compiled binary; retrying once.`);
      r = spawn();
      if (stalled(r))
        throw new Error(`${what} stalled twice for ${SPAWN_LIMIT_MS / 1000}s\n${String(r.stderr ?? '').slice(-600)}`);
    }
    let json: any;
    try {
      json = JSON.parse(r.stdout);
    } catch {
      json = undefined;
    }
    return { code: r.status, json, stdout: r.stdout, stderr: r.stderr };
  };
  return { claudeHome, cli, env };
}

const GREET =
  'export function greet(name: string): string {\n  return `Hello, ${name}!`;\n}\n';
const FAREWELL_V1 =
  'export function farewell(name: string): string {\n  return `Bye ${name}`;\n}\n';
const FAREWELL =
  'export function farewell(name: string): string {\n  return `Goodbye, ${name}. See you soon!`;\n}\n';
const MANUAL = 'export const handWrittenLimit = 42; // tuned by hand after review\n';

/**
 * S1 asks for greet; the agent writes it and the tests pass (R1).
 * S2 asks for farewell; a scratch file is written and dropped (dead end), the
 * tests fail (R2), farewell is rewritten and no check runs again.
 * A hand-written file arrives only in the commit.
 */
function scenario() {
  const { claudeHome, cli, env } = setup();
  const repo = makeRepo();
  const log = new ClaudeLog(repo.root)
    .prompt('Add a greet helper that says hello by name')
    .write(join(repo.root, 'src/greet.ts'), GREET)
    .bash('bun test', '3 pass\n0 fail')
    .prompt('Now add farewell too, keep it friendly')
    .write(
      join(repo.root, 'src/scratch.ts'),
      'export const scratchPadValueForTrying = 1;\n',
    )
    .write(join(repo.root, 'src/farewell.ts'), FAREWELL_V1)
    .bash('bun test', '3 pass\n1 fail', true)
    .write(join(repo.root, 'src/farewell.ts'), FAREWELL);
  log.save(claudeHome, 'graph');
  mkdirSync(join(repo.root, 'src'), { recursive: true });
  writeFileSync(join(repo.root, 'src/greet.ts'), GREET);
  writeFileSync(join(repo.root, 'src/farewell.ts'), FAREWELL);
  writeFileSync(join(repo.root, 'src/manual.ts'), MANUAL);
  git(repo.root, ['add', '.']);
  git(repo.root, ['commit', '-q', '-m', 'feat: greet and farewell helpers']);
  return { repo, cli, env };
}

describe('evidence graph', () => {
  test('the engine loads in this runtime', () => {
    expect(graphEngineAvailable()).toEqual({ ok: true });
    const g = GraphEngine.open();
    expect(g.run('RETURN 1 + 1 AS x').rows).toEqual([{ x: 2 }]);
    expect(() => g.run('MATCH (n RETURN n')).toThrow();
    g.close();
  });

  // Twelve CLI processes (a digest, then queries); under test:compiled on
  // Windows that alone came close to the 60 s default and timed out four times.
  test('digest links files to prompts and checks, and names later edits', () => {
    const { repo, cli } = scenario();
    const r = cli(repo.root, '--json', 'digest', '--offline');
    expect(r.code).toBe(0);
    const run = r.json.run as string;
    const runDir = r.json.runDir as string;
    expect(existsSync(join(runDir, 'evidence-graph.json'))).toBe(true);
    const digest = JSON.parse(readFileSync(r.json.digestPath, 'utf8'));
    const file = (p: string) => digest.files.find((f: any) => f.path === p);
    expect(file('src/greet.ts').facts).toEqual(['S1']);
    expect(file('src/farewell.ts').facts).toEqual(['S2']);
    // greet's last edit came before both runs; farewell was rewritten after R2.
    expect(file('src/greet.ts').checksAfterLastEdit).toEqual(['R2:failed', 'R1:passed']);
    expect(file('src/farewell.ts').checksAfterLastEdit).toBeUndefined();
    const runs = digest.sessions[0].runs;
    expect(runs.find((x: any) => x.id === 'R1').laterEdits).toEqual(['src/farewell.ts']);
    expect(runs.find((x: any) => x.id === 'R2').laterEdits).toEqual(['src/farewell.ts']);
    expect(digest.graph.hunks).toBe(3);
    expect(digest.graph.linkedHunks).toBe(2);
    expect(digest.graph.deadEndEdits).toBe(1); // scratch.ts; farewell v1 still has a surviving line

    const review = JSON.parse(readFileSync(join(runDir, 'graph-review.json'), 'utf8'));
    expect(review.unverified.map((u: any) => u.file).sort()).toEqual([
      'src/farewell.ts',
      'src/manual.ts',
    ]);
    expect(review.unexplained.map((u: any) => u.file)).toEqual(['src/manual.ts']);
    expect(review.unexplained[0].diff).toMatch(/^diff:\d+(-\d+)?$/);

    // Named queries over the stored graph, printed as TOON by default.
    const why = cli(repo.root, 'query', 'why', 'src/farewell.ts', '--run', run);
    expect(why.code).toBe(0);
    expect(why.stdout).toContain(
      'turns[1]{prompt,pushback,edits,survivingLines,deadEndEdits,diff,facts,text}:',
    );
    expect(why.stdout).toMatch(/S2,null,2,\d+,0,diff:\d+/);
    // Every hunk is listed, including one no captured edit explains.
    const manual = cli(
      repo.root,
      '--json',
      'query',
      'why',
      'src/manual.ts',
      '--run',
      run,
    );
    const hunks = manual.json.sections.find((x: any) => x.title === 'hunks').rows;
    expect(hunks).toHaveLength(1);
    expect(hunks[0].explained).toBe('no captured edit; read the patch');
    expect(hunks[0].diff).toMatch(/^diff:\d+/);
    const outlined = cli(repo.root, '--json', 'query', 'outline', '--run', run);
    expect(outlined.json.sections.map((x: any) => x.title)).toEqual(['files', 'commits']);
    const unverified = cli(repo.root, '--json', 'query', 'unverified', '--run', run);
    expect(unverified.json.sections[0].rows.map((x: any) => x.file)).toEqual([
      'src/farewell.ts',
      'src/manual.ts',
    ]);
    const turn = cli(repo.root, '--json', 'query', 'turn', 'S2', '--run', run);
    const files = turn.json.sections[1].rows;
    expect(files.find((f: any) => f.file === 'src/scratch.ts')).toMatchObject({
      surviving: 0,
      deadEnds: 1,
    });
    expect(turn.json.sections[2].rows.map((f: any) => f.id)).toEqual(['R2']);
    const stale = cli(repo.root, '--json', 'query', 'stale', 'R1', '--run', run);
    expect(stale.json.sections[1].rows).toEqual([
      { file: 'src/farewell.ts', role: 'behavior' },
    ]);
    const byLine = cli(
      repo.root,
      '--json',
      'query',
      'why',
      'src/greet.ts:2',
      '--run',
      run,
    );
    expect(byLine.json.sections[0].rows[0].prompt).toBe('S1');
    const cypher = cli(
      repo.root,
      '--json',
      'query',
      '--cypher',
      'MATCH (p:Prompt) RETURN p.id AS id ORDER BY id',
      '--run',
      run,
    );
    expect(cypher.json.sections[0].rows).toEqual([{ id: 'S1' }, { id: 'S2' }]);
    const write = cli(
      repo.root,
      'query',
      '--cypher',
      'MATCH (p:Prompt) DETACH DELETE p',
      '--run',
      run,
    );
    expect(write.code).toBe(1);
    expect(write.stderr).toContain('read queries');
    expect(cli(repo.root, 'query', 'nope', '--run', run).code).toBe(1);
    const outline = cli(repo.root, 'query', 'outline', '--run', run);
    expect(outline.stdout).toContain('files[3]{');
    // TOON quotes a value that reads as a number, so an all-digit short SHA
    // (about 1 commit in 300) comes out as "992475804136".
    expect(outline.stdout).toMatch(
      /\n  src\/farewell\.ts,behavior,3,0,1,0,S2,("?)[0-9a-f]{12}\1,none\n/,
    );
    expect(outline.stdout).toMatch(
      /\n  src\/greet\.ts,behavior,3,0,1,0,S1,("?)[0-9a-f]{12}\1,R2:failed R1:passed\n/,
    );
    expect(outline.stdout).toMatch(
      /\n  src\/manual\.ts,behavior,1,0,1,1,"",("?)[0-9a-f]{12}\1,no captured edit\n/,
    );
  }, 180_000);

  test('with no run on the final code, the brief keeps the latest run of each kind', () => {
    const { claudeHome, cli } = setup();
    const repo = makeRepo();
    new ClaudeLog(repo.root)
      .prompt('Add a greet helper that says hello by name')
      .write(join(repo.root, 'src/greet.ts'), GREET)
      .bash('bun test', '3 pass\n0 fail')
      .bash('bun test tests/greet.test.ts', '1 pass\n1 fail', true)
      .bash('bun test', '4 pass\n0 fail')
      .write(join(repo.root, 'src/farewell.ts'), FAREWELL)
      .save(claudeHome, 'graph');
    mkdirSync(join(repo.root, 'src'), { recursive: true });
    writeFileSync(join(repo.root, 'src/greet.ts'), GREET);
    writeFileSync(join(repo.root, 'src/farewell.ts'), FAREWELL);
    git(repo.root, ['add', '.']);
    git(repo.root, ['commit', '-q', '-m', 'feat: greet and farewell helpers']);
    const r = cli(repo.root, '--json', 'digest', '--offline');
    const b = cli(repo.root, '--json', 'query', 'brief', '--run', r.json.run);
    const v = b.json.sections.find((x: any) => x.title === 'validation').rows;
    // `bun test` ran first and last: its last run, not the focused one, is the latest test.
    expect(v.map((x: any) => [x.cmd, x.outcome])).toEqual([['bun test', 'passed']]);
  });

  test('the brief groups changes, scopes reasons and dates checks', () => {
    const { repo, cli } = scenario();
    const r = cli(repo.root, '--json', 'digest', '--offline');
    const b = cli(repo.root, '--json', 'query', 'brief', '--run', r.json.run);
    expect(b.code).toBe(0);
    const sec = (t: string) => b.json.sections.find((x: any) => x.title === t).rows;
    expect(b.json.sections.map((x: any) => x.title)).toEqual([
      'limits',
      'doNotSay',
      'changes',
      'behaviors',
      'process',
      'requests',
      'background',
      'commitMessages',
      'tests',
      'housekeeping',
      'validation',
      'headScan',
    ]);
    const changes = sec('changes');
    const of = (file: string) =>
      changes.find((c: any) => c.where.some((w: string) => w.startsWith(file)));
    // One commit, so changes split by the request whose edits survive in them.
    expect(of('src/greet.ts').requests).toEqual(['S1']);
    expect(of('src/greet.ts').where).toEqual(['src/greet.ts (greet)']);
    expect(of('src/farewell.ts').requests).toEqual(['S2']);
    expect(of('src/farewell.ts')).not.toBe(of('src/greet.ts'));
    expect(sec('requests').map((x: any) => x.ref)).toEqual(['S1', 'S2']);
    expect(sec('requests')[0].text).toContain('greet helper');
    // One goal; no "first"/"later request" labels.
    expect(sec('requests').map((x: any) => x.kind)).toEqual([
      'goal; user request',
      'user request',
    ]);
    // The goal is this PR's own request already: no background row repeats it.
    expect(sec('background')).toEqual([]);
    // The last run of each command; it ran before farewell's final edit.
    const v = sec('validation');
    expect(v.map((x: any) => x.check)).toEqual(['R2']);
    expect(v[0].editedAfter).toEqual(['src/farewell.ts']);
    expect(v[0].when).toBe('before later edits to the files in editedAfter');
    const limits = sec('limits')
      .map((x: any) => x.limit)
      .join('\n');
    expect(limits).toContain('src/farewell.ts');
    expect(limits).not.toContain('src/greet.ts:');
    // No pass after the commit: an open point, said once (process rows drop it).
    expect(limits).toMatch(
      /No passing check run was recorded after the last commit \([0-9a-f]{12}\); the last pass \(R1, test\) came before it, and src\/farewell\.ts changed between them\./,
    );
    // Only open points: no instructions to the writer.
    expect(sec('limits').every((x: any) => x.kind === 'open')).toBe(true);
    // The hand-written file came with no request of its own turn's.
    expect(sec('process').map((x: any) => [x.ref, x.kind, x.fact])).toEqual([
      [
        'PR1',
        'session',
        "Claude Code session, edits survive; turns that produced this PR's edits or commits: S1, S2.",
      ],
      ['PR2', 'plan', 'No plan or decision was recorded.'],
      [
        'PR3',
        'test',
        "`bun test` passed in the first run, then failed (passing to failing). 2 runs in this PR's turns, in order: passed (R1), then failed (R2).",
      ],
    ]);
  });

  test('prepare stores the review plan and its next step follows it', () => {
    const { repo, cli } = scenario();
    const prepared = cli(
      repo.root,
      '--json',
      'prepare', '--drafter-model', 'main',
      '--offline',
      '--review-passes',
      '3',
      '--review-lenses',
      'a, b, c.',
      '--reviewer-model',
      'terra',
      '--reviewer-effort',
      'xhigh',
      // The reviewer-agent path (auto now picks tracetoon review run on both hosts).
      '--reviewer-runner',
      'agent',
    );
    const run = prepared.json.run;
    const plan = JSON.parse(
      readFileSync(join(prepared.json.runDir, 'review-plan.json'), 'utf8'),
    );
    expect(plan).toEqual({
      v: 1,
      passes: 3,
      lenses: ['a', 'b', 'c'],
      reviewerModel: 'terra',
      reviewerEffort: 'xhigh',
      recheck: 'none', // the shipped SKILL's Review recheck line
    });
    expect(prepared.json.reviewPlan).toEqual(plan);
    expect(prepared.json.next).toContain('IN PARALLEL');
    expect(prepared.json.next).toContain(
      `tracetoon review-packet --lean --lens <lens> --run ${run}`,
    );
    expect(prepared.json.next).toContain('references/reviewer-lens-<lens>.md');
    expect(prepared.json.next).toContain(
      '--reviewer-model terra --reviewer-effort xhigh',
    );
    expect(prepared.json.next).toContain('--rebind');
    // SKILL defaults store a default plan, and the next step is the single reviewer.
    const plain = cli(
      repo.root,
      '--json',
      'prepare', '--drafter-model', 'main',
      '--offline',
      '--run',
      run,
      '--review-passes',
      '1',
      '--review-lenses',
      'none',
      '--reviewer-effort',
      'default',
      '--reviewer-model',
      'same as the main agent',
      '--reviewer-runner',
      'agent',
      '--review-recheck',
      'once',
    );
    expect(
      JSON.parse(readFileSync(join(plain.json.runDir, 'review-plan.json'), 'utf8')),
    ).toEqual({ v: 1, passes: 1, lenses: [] });
    expect(plain.json.reviewPlan).toBeUndefined();
    expect(plain.json.next).toContain('one fresh independent reviewer');
    const bad = cli(repo.root, '--json', 'prepare', '--offline', '--review-lenses', 'z');
    expect(bad.json.error).toContain('Unknown review lens');
  });

  test('delegated drafting: prepare writes drafter-packet.md and prints only coordinator steps', () => {
    const saved = process.env.TRACETOON_HOST_AGENT;
    for (const host of ['claude', 'codex'] as const) {
      process.env.TRACETOON_HOST_AGENT = host;
      try {
        const { repo, cli } = scenario();
        const prepared = cli(
          repo.root,
          '--json',
          'prepare',
          '--offline',
          '--drafter-model',
          'standard',
          ...['--review-passes', '2', '--review-lenses', 'd', '--reviewer-model', 'cheap'],
          ...['--reviewer-effort', 'xhigh', '--reviewer-runner', 'auto', '--review-recheck', 'none'],
        );
        const run = prepared.json.run;
        const model = host === 'claude' ? 'sonnet' : 'gpt-6.1-terra';
        // The coordinator never sees the brief; the drafter packet carries it.
        expect(prepared.json.brief).toBeUndefined();
        expect(prepared.json.drafter.model).toBe(model);
        expect(prepared.json.next).toContain("Coordinate; don't draft.");
        expect(prepared.json.next).toContain(host === 'codex' ? `model: "${model}"` : `model "${model}"`);
        // The drafter stops at READY TO PUBLISH; the coordinator publishes (its
        // permissions may push and open the PR, a subagent's may not).
        expect(prepared.json.next).toContain('READY TO PUBLISH');
        expect(prepared.json.next).toContain(`tracetoon publish --run ${run}`);
        expect(prepared.json.next).not.toContain('Drafting rules');
        const packet = readFileSync(prepared.json.drafter.packet, 'utf8');
        expect(packet).toContain('## Evidence brief');
        expect(packet).toContain('Drafting rules');
        expect(packet).toContain(`tracetoon publish --run ${run}\`, stop there: don't run publish`);
        expect(packet).toContain('READY TO PUBLISH');
        expect(packet).not.toContain('PUBLISHED <PR URL>');
        expect(packet).toContain('Send no other messages');
        expect(packet).not.toContain('quick path');
        const brief = cli(repo.root, '--json', 'query', 'brief', '--run', run);
        expect(brief.code).toBe(0);
        // Both hosts: the drafter starts the reviewers with tracetoon review run
        // (claude -p on Claude Code, codex exec on Codex); no handback.
        expect(packet).toContain(`tracetoon review run --all --run ${run}`);
        expect(packet).not.toContain('PACKETS READY');
        // The review is explained where the drafter reads it, and a denial stops with a signal.
        expect(packet).toContain('whose only input is the review packet');
        expect(packet).toContain('REVIEW BLOCKED: <the denied command>');
        if (host === 'codex') expect(prepared.json.next).toContain('wait_agent ONCE');
        else expect(prepared.json.next).not.toContain('SendMessage');
      } finally {
        if (saved === undefined) delete process.env.TRACETOON_HOST_AGENT;
        else process.env.TRACETOON_HOST_AGENT = saved;
      }
    }
  });

  test('delegated drafting with inherit runs the drafter on the session model', () => {
    const saved = process.env.TRACETOON_HOST_AGENT;
    process.env.TRACETOON_HOST_AGENT = 'claude';
    try {
      const { repo, cli } = scenario();
      const p = cli(repo.root, '--json', 'prepare', '--offline', '--drafter-model', 'inherit', '--drafter-effort', 'low');
      expect(p.json.drafter.model).toBe('inherit');
      expect(p.json.next).toContain('effort "low"');
      expect(p.json.next).toContain('no model argument (it runs on your model)');
      expect(p.json.next).not.toContain('model "inherit"');
    } finally {
      if (saved === undefined) delete process.env.TRACETOON_HOST_AGENT;
      else process.env.TRACETOON_HOST_AGENT = saved;
    }
  });

  test('Codex coordinator names the exact spawn_agent arguments, reasoning_effort required', () => {
    const saved = process.env.TRACETOON_HOST_AGENT;
    process.env.TRACETOON_HOST_AGENT = 'codex';
    try {
      const { repo, cli } = scenario();
      const p = cli(repo.root, '--json', 'prepare', '--offline', '--drafter-model', 'inherit', '--drafter-effort', 'low');
      expect(p.json.next).toContain('`reasoning_effort: "low"` (required');
      expect(p.json.next).toContain('`fork_turns: "none"`');
      expect(p.json.next).not.toContain('if spawn_agent takes one');
      expect(p.json.next).not.toContain('model: "inherit"');
    } finally {
      if (saved === undefined) delete process.env.TRACETOON_HOST_AGENT;
      else process.env.TRACETOON_HOST_AGENT = saved;
    }
  });

  test('an expected comic keeps delegation on: the drafter handles it', () => {
    const saved = process.env.TRACETOON_HOST_AGENT;
    process.env.TRACETOON_HOST_AGENT = 'claude';
    try {
      const { repo, cli } = scenario();
      const p = cli(repo.root, '--json', 'prepare', '--offline', '--drafter-model', 'inherit');
      expect(p.json.comic.expected).toBe(true);
      expect(p.json.drafter.model).toBe('inherit');
      expect(p.json.brief).toBeUndefined();
      expect(p.json.next).not.toContain('tracetoon comic packet');
    } finally {
      if (saved === undefined) delete process.env.TRACETOON_HOST_AGENT;
      else process.env.TRACETOON_HOST_AGENT = saved;
    }
  });

  describe('the delegated drafter draws the comic', () => {
    const expectation = (over: Partial<ComicExpectation>): ComicExpectation => ({
      expected: true,
      why: 'comics are on by default (comic: allowed)',
      route: { kind: 'ready', route: 'codex', text: 'Codex can draw.' },
      askSetup: false,
      ...over,
    });
    const paths = {
      run: 'r1',
      runDir: '/tmp/run-r1',
      repoRoot: '/tmp/repo',
      launcher: 'tracetoon',
      skillDir: '/tmp/skill',
    };
    for (const host of ['claude', 'codex'] as const) {
      test(`${host}: a ready route: tracetoon comic run draws and judges it, before publish`, () => {
        const next = graphNext('r1', undefined, expectation({}), { role: 'drafter', host });
        expect(next).toContain('tracetoon comic run --run r1');
        expect(next).toContain('fresh comic author and fresh judges itself');
        expect(next).toContain('COMIC SETUP:');
        expect(next.indexOf('tracetoon comic run')).toBeLessThan(
          next.indexOf('tracetoon publish --run r1'),
        );
        expect(next).not.toContain('hand it to ONE fresh subagent');
        expect(coordinatorNext(paths, host, 'inherit', undefined, true, 'low', true)).toContain(
          'COMIC SETUP:',
        );
      });
      test(`${host}: image setup pending: comic run records the skip; the line is relayed`, () => {
        const comic = expectation({
          route: { kind: 'setup', text: 'No image route, so PRs get no comic.' },
          askSetup: true,
        });
        const next = graphNext('r1', undefined, comic, { role: 'drafter', host });
        expect(next).toContain('tracetoon comic run --run r1');
        expect(next).toContain('add that line to your final reply');
        const coordinator = coordinatorNext(paths, host, 'inherit', undefined, true, 'low', true);
        expect(coordinator).toContain('If its reply has a `COMIC SETUP:` line, put its question to the user');
        expect(coordinator).toContain('tracetoon config set comic off');
        expect(coordinator).toContain('REVIEW BLOCKED: <command>');
        expect(coordinator).toContain('only on their yes run it yourself');
        expect(coordinator).not.toContain('tracetoon comic packet');
      });
      test(`${host}: no comic expected: no comic text`, () => {
        const comic = expectation({ expected: false, state: 'off', why: '' });
        const next = graphNext('r1', undefined, comic, { role: 'drafter', host });
        expect(next).not.toContain('comic');
        expect(next).not.toContain('COMIC SETUP');
        expect(
          coordinatorNext(paths, host, 'inherit', undefined, true, 'low', false),
        ).not.toMatch(/comic/i);
      });
    }
  });

  test('delegation is off for main and for an unknown host', () => {
    const saved = process.env.TRACETOON_HOST_AGENT;
    process.env.TRACETOON_HOST_AGENT = 'none';
    try {
      const { repo, cli } = scenario();
      const p = cli(repo.root, '--json', 'prepare', '--offline', '--drafter-model', 'standard');
      expect(p.json.drafter).toBeUndefined();
      expect(p.json.next).toContain('reviewed brief path');
      expect(typeof p.json.brief).toBe('string');
    } finally {
      if (saved === undefined) delete process.env.TRACETOON_HOST_AGENT;
      else process.env.TRACETOON_HOST_AGENT = saved;
    }
  });

  test('a check run after prepare reaches Validation without task begin (candidate69 regression)', () => {
    const { repo, cli } = scenario();
    const prepared = cli(repo.root, '--json', 'prepare', '--offline', '--drafter-model', 'main');
    const run = prepared.json.run;
    expect(existsSync(join(prepared.json.runDir, 'task.json'))).toBe(false);
    const check = cli(repo.root, '--json', 'check', '--run', run, '--name', 'tests', '--', process.execPath, '-e', '1');
    expect(check.code).toBe(0);
    writeFileSync(join(prepared.json.runDir, 'title.txt'), 'Greet by name');
    writeFileSync(
      join(prepared.json.runDir, 'body.md'),
      'Greets by name.\n\n<!-- tracetoon:validation -->\n',
    );
    const r = cli(repo.root, '--json', 'render', '--run', run, '--no-comic');
    expect(r.code).toBe(0);
    const body = readFileSync(join(prepared.json.runDir, 'final-body.md'), 'utf8');
    const validation = body.split('## Validation')[1] ?? '';
    expect(validation).toMatch(/passed.*run on the submitted content|Checks passed on the submitted content/);
  });

  test('lean render writes the Validation section and checks ref tags', () => {
    const { repo, cli } = scenario();
    // The single-reviewer plan (the shipped SKILL asks for more; see below).
    const prepared = cli(
      repo.root,
      '--json',
      'prepare', '--drafter-model', 'main',
      '--offline',
      ...['--review-passes', '1', '--review-lenses', 'none'],
      ...['--reviewer-model', 'same', '--reviewer-effort', 'default'],
      ...['--reviewer-runner', 'agent', '--review-recheck', 'once'],
    );
    const run = prepared.json.run;
    // With a brief, the default is the reviewed path: inline draft from
    // drafting.md, one fresh reviewer on the lean packet; quick path is opt-in.
    expect(prepared.json.next).toContain('reviewed brief path');
    expect(prepared.json.next).toContain('references/drafting.md');
    expect(prepared.json.next).toContain('no fixed section list');
    expect(prepared.json.next).toContain(`tracetoon review-packet --lean --run ${run}`);
    expect(prepared.json.next).toContain('one fresh independent reviewer');
    expect(prepared.json.next).toContain('references/reviewer-lean.md');
    expect(prepared.json.next).toContain('review-findings.json');
    expect(prepared.json.next).toContain(`tracetoon review import --run ${run}`);
    expect(prepared.json.next).toContain('same reviewer');
    expect(prepared.json.next).toContain('quick path');
    expect(prepared.json.next).not.toContain('contribution-workflow.md');
    expect(prepared.json.brief).not.toContain('branching or fallback line');
    const b = cli(repo.root, '--json', 'query', 'brief', '--run', run);
    const changes = b.json.sections.find((x: any) => x.title === 'changes').rows;
    const id = (file: string) =>
      changes.find((c: any) => c.where.some((w: string) => w.startsWith(file))).change;
    const runDir = prepared.json.runDir;
    writeFileSync(join(runDir, 'title.txt'), 'Add greet and farewell helpers');
    writeFileSync(
      join(runDir, 'body.md'),
      [
        `Adds a greet helper that says hello by name. [${id('src/greet.ts')}, S1]`,
        `Adds a farewell helper that says goodbye. [${id('src/farewell.ts')}; S2, X9]`,
        'The tests passed after every change.',
        'Reviewers can start at the farewell helper in its own file.',
        '',
        '## Testing',
        '',
        '<!-- tracetoon:validation -->',
        '',
      ].join('\n'),
    );
    const r = cli(repo.root, '--json', 'render', '--run', run, '--no-comic', '--lean');
    expect(r.code).toBe(0);
    const body = readFileSync(join(runDir, 'final-body.md'), 'utf8');
    expect(body).not.toContain('[CH');
    expect(body).not.toContain('tracetoon:validation');
    expect(body).toContain('## Validation');
    expect(body).not.toContain('## Testing');
    // The section quotes the brief's row: the failing run, before farewell's last edit.
    expect(body).toContain(
      '- `bun test`: failed (3 pass, 1 fail) in the session logs, before later edits to src/farewell.ts.',
    );
    // The unchecked file is an open point for the prose, not repeated in the section.
    expect(body).not.toContain('No recorded passing test');
    expect(r.json.briefCheck).toMatchObject({
      validationSection: true,
      tags: 5,
      unknownRefs: ['X9'],
      validationClaims: ['The tests passed after every change.'],
      untagged: [
        'The tests passed after every change.',
        'Reviewers can start at the farewell helper in its own file.',
      ],
    });
    expect(r.json.contributionReview.status).toBe('skipped');
  });

  test('hunks: a moved or reflowed line is counted as moved, not as a changed value or rule', () => {
    const patch = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,6 +1,6 @@',
      '-  if (count > 10) return;',
      '-  const limit = 10;',
      ' function run() {',
      '+  const limit = 20;',
      '   work();',
      '+    if (count > 10) return;',
      ' }',
      'diff --git a/docs/guide.md b/docs/guide.md',
      '--- a/docs/guide.md',
      '+++ b/docs/guide.md',
      '@@ -1,3 +1,3 @@',
      '-Runs stop after 10 retries and the',
      '-limit can be raised with --max.',
      '+Runs stop after 10 retries and the limit',
      '+can be raised with --max.',
      '',
    ].join('\n');
    const [code, doc] = patchHunks(patch);
    // The moved condition is neither a changed nor an added/removed condition;
    // the value that really changed still pairs.
    expect(code!.moved).toBe(1);
    expect(code!.pairs).toEqual(['const limit = 10; → const limit = 20;']);
    expect(code!.conds.some((c) => c.includes('count > 10'))).toBe(false);
    // Key lines never quote the moved line as removed.
    expect(code!.code.some((l) => l.includes('count > 10'))).toBe(false);
    // Reflowed prose: no pair, all lines moved.
    expect(doc!.moved).toBe(2);
    expect(doc!.pairs).toEqual([]);
  });

  test('hunks: a line moved between hunks of a file is cancelled once on each side', () => {
    const patch = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,3 +1,2 @@',
      ' function first() {',
      '-  retry(limit, 30);',
      ' }',
      '@@ -20,2 +19,3 @@ function second() {',
      '   work();',
      '+  retry(limit, 30);',
      ' }',
      '@@ -40,2 +40,2 @@ function third() {',
      '-  retry(limit, 30);',
      '+  retry(limit, 60);',
      ' }',
      '',
    ].join('\n');
    const [a, b, c] = patchHunks(patch);
    expect(a!.moved).toBe(1);
    expect(b!.moved ?? 0).toBe(0);
    // The third hunk's removal is a real change: the one added copy was spent.
    expect(c!.moved ?? 0).toBe(0);
    expect(c!.pairs).toEqual(['retry(limit, 30); → retry(limit, 60);']);
  });

  test('hunks: owns names functions with changed code, not the @@ context or moved lines', () => {
    const patch = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -10,5 +10,8 @@ export function before(x: number) {',
      '   return x;',
      ' }',
      ' export function after(y: number) {',
      '+  if (y > 3) return 0;',
      '   return y;',
      ' }',
      '+export const budget = () =>',
      '+  Number(process.env.BUDGET) || 100;',
      '@@ -40,4 +43,4 @@',
      ' export function mover() {',
      '-  const a = compute(1, 2);',
      '   step();',
      '+  const a = compute(1, 2);',
      ' }',
      '',
    ].join('\n');
    const [h, m] = patchHunks(patch);
    expect(h!.scope).toBe('before');
    expect(h!.owns).toEqual(['after', 'budget']);
    expect(h!.readers).toEqual(['budget']);
    // Only moved lines: `mover` owns no change.
    expect(m!.owns).toEqual([]);
  });

  test('hunks: symbols end with their body, imports define nothing, values and tests are read', () => {
    const patch = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,8 +1,12 @@ function includesPath(hay: string): boolean {',
      " import { detect, type Interop } from './interop.ts';",
      '+import { split } from "./shell.ts";',
      '   return false;',
      ' }',
      ' ',
      '+/** The directory a command runs in. */',
      '+export function leadingCd(cmd: string) {',
      '+  return cmd;',
      '+}',
      ' function windowFor() {',
      '-  return last + 30 * 60_000;',
      '+  return last + 5 * 60_000;',
      ' }',
      '',
    ].join('\n');
    const [h] = patchHunks(patch);
    // includesPath closed before the new lines; the import line names no symbol.
    expect(h!.touched).toEqual(['leadingCd', 'windowFor']);
    expect(h!.fresh).toEqual(['leadingCd']);
    expect(h!.pairs).toEqual(['return last + 30 * 60_000; → return last + 5 * 60_000;']);
    expect(
      definedSymbol("import { detect, type Interop } from './interop.ts';"),
    ).toBeUndefined();
    expect(valuePairs(['  return items.some(x);'], ['  return items.find(x);'])).toEqual(
      [],
    );
    expect(testTitles("  test('splits chains and pipes', () => {")).toEqual([
      'splits chains and pipes',
    ]);
    expect(testTitles('def test_quiet_commits():')).toEqual(['test_quiet_commits']);
  });

  test('a commit sentence is placed at the hunks that share its rarer words', () => {
    const hunks = [
      {
        file: 'src/correlate.ts',
        symbols: ['repoRel'],
        words: ['git', 'repo', 'rel', 'path', 'files'],
      },
      {
        file: 'src/pr.ts',
        symbols: ['parseUnifiedDiff'],
        words: ['binary', 'diff', 'files', 'parse'],
      },
      { file: 'tests/a.test.ts', symbols: [], words: ['git', 'binary', 'repo', 'files'] },
    ];
    expect(describedHunks(hunks, 'Files under .git are not repo edits.')).toEqual([
      'src/correlate.ts',
    ]);
    expect(describedHunks(hunks, 'Binary changes in the diff count.')).toEqual([
      'src/pr.ts',
    ]);
    expect(describedHunks(hunks, 'Unrelated wording here.')).toEqual([]);
  });

  test('the Validation section is short: tests first, unreadable non-tests and withheld commands out', () => {
    const rows = [
      {
        check: 'R1',
        kind: 'build',
        outcome: 'unknown',
        cmd: 'bun run bundle',
        editedAfter: [],
      },
      {
        check: 'R2',
        kind: 'eval',
        outcome: 'passed',
        cmd: 'python "‹withheld›"',
        editedAfter: [],
      },
      {
        check: 'R3',
        kind: 'typecheck',
        outcome: 'passed',
        cmd: 'bun x tsc --noEmit',
        when: 'after the last edit the logs captured',
        editedAfter: [],
      },
      {
        check: 'R4',
        kind: 'test',
        outcome: 'passed',
        result: '96 pass; 0 fail',
        cmd: 'bun test',
        when: 'after the last edit the logs captured',
        editedAfter: [],
        history: '2 of 3 earlier test runs failed',
      },
    ];
    const v = validationSection({
      unchecked: [],
      sections: [{ title: 'validation', rows }],
    } as any);
    expect(v.split('\n').filter((l) => l.startsWith('- '))).toEqual([
      // Its own result lines; a typecheck pass known only from an exit status is left out.
      '- `bun test`: passed (96 pass, 0 fail) in the session logs.',
      "- The session logs don't show whether these runs saw the final commit.",
    ]);
  });

  test('a sentence listing several behaviors, or fitting two files equally, is placed nowhere', () => {
    expect(
      listsSeveral(
        'Files under .git are not repo edits; binary files count as changed, and work after the last commit belongs to the next PR.',
      ),
    ).toBe(true);
    expect(listsSeveral('Sharing a session no longer makes two PRs a saga.')).toBe(false);
    const tie = [
      { file: 'src/a.ts', symbols: [], words: ['commit', 'quiet', 'subject'] },
      { file: 'src/b.ts', symbols: [], words: ['commit', 'quiet', 'subject'] },
    ];
    expect(describedHunks(tie, 'Quiet commits are recognized by their subject.')).toEqual(
      [],
    );
    // A symbol whose name shares the sentence's words wins (commands → commandKey).
    const named = [
      {
        file: 'src/digest/build.ts',
        symbols: ['commandKey'],
        words: ['runner', 'label'],
      },
      {
        file: 'src/correlate/correlate.ts',
        symbols: ['matchSession'],
        words: ['runner', 'label'],
      },
    ];
    expect(
      describedHunks(named, 'Test commands are labeled by their test runner.'),
    ).toEqual(['src/digest/build.ts']);
  });

  test('coverage lists open limits; eval rows stay out of Validation', () => {
    const b = {
      unchecked: [],
      sections: [
        {
          title: 'limits',
          rows: [
            {
              ref: 'L1',
              kind: 'open',
              limit:
                'Only commit abc1234\'s message reports "50/50"; no captured run shows that result.',
            },
            {
              ref: 'L2',
              kind: 'instruction',
              limit: 'Before writing "always" about x, read its conditions.',
            },
          ],
        },
        {
          title: 'changes',
          rows: [
            {
              change: 'CH1',
              where: ['src/shell.ts (splitCommands)'],
              newSymbols: ['splitCommands'],
            },
          ],
        },
        {
          title: 'validation',
          rows: [
            {
              check: 'R1',
              kind: 'eval',
              outcome: 'passed',
              result: '50/50 checks pass',
              cmd: 'bun scripts/eval.ts',
              editedAfter: [],
            },
            {
              check: 'R2',
              kind: 'test',
              outcome: 'passed',
              result: '9 pass; 0 fail',
              cmd: 'bun test',
              editedAfter: [],
            },
          ],
        },
      ],
    } as any;
    const r = applyBrief(
      'The shell module changes how commands split. [CH1]\n\n<!-- tracetoon:validation -->',
      b,
    );
    // A commit-message result is the writer's to attribute: listed for the writer,
    // never written into Validation by render.
    expect(r.uncovered).toEqual([]);
    expect(r.openLimits).toEqual([
      'L1: Only commit abc1234\'s message reports "50/50"; no captured run shows that result.',
    ]);
    expect(r.text).not.toContain('Open points:');
    expect(r.text).toContain(
      '- `bun test`: passed (9 pass, 0 fail) in the session logs.',
    );
    expect(r.text).not.toContain('eval.ts');
  });

  test('a brief ref left in the prose is flagged for rewording', () => {
    const b = {
      unchecked: [],
      sections: [
        {
          title: 'tests',
          rows: [{ ref: 'T1', file: 'tests/shell.test.ts', titles: ['x'] }],
        },
      ],
    } as any;
    const r = applyBrief('No test in T1 names backtick quotes yet. [T1]', b);
    expect(r.flags.map((f) => [f.severity, f.problem.slice(0, 22)])).toEqual([
      ['fix', 'T1 is a brief ref, not'],
    ]);
    expect(applyBrief('The shell tests cover chains and pipes. [T1]', b).flags).toEqual(
      [],
    );
  });

  test('a current tracetoon check receipt keeps its counts; a log run with no result lines is dropped', () => {
    const v = validationSection({
      unchecked: [],
      sections: [
        {
          title: 'validation',
          rows: [
            {
              check: 'V1',
              kind: 'test',
              outcome: 'passed',
              result: '96 pass; 0 fail',
              cmd: 'bun test',
              when: 'fresh: run on the submitted content',
              editedAfter: [],
            },
            {
              check: 'R4',
              kind: 'typecheck',
              outcome: 'passed',
              result: null,
              cmd: 'bun x tsc --noEmit',
              when: 'after the last edit the logs captured',
              editedAfter: [],
            },
          ],
        },
      ],
    } as any);
    expect(v).toContain(
      '- `bun test`: passed (96 pass, 0 fail), run on the submitted content.',
    );
    expect(v).not.toContain('tsc');
    expect(v).not.toContain("can't tell whether");
  });

  test('every tracetoon check receipt is listed, a bundle check included', () => {
    const r = (
      check: string,
      kind: string,
      cmd: string,
      result: string | null = null,
    ) => ({
      check,
      kind,
      outcome: 'passed',
      result,
      cmd,
      when: 'fresh: run on the submitted content',
      editedAfter: [],
    });
    const v = validationSection({
      unchecked: [],
      sections: [
        {
          title: 'validation',
          rows: [
            r('V1', 'typecheck', 'bun x tsc --noEmit'),
            r('V2', 'test', 'bun test', '96 pass; 0 fail'),
            r('V3', 'build', 'bun run bundle'),
            r('V4', 'lint', 'bun x prettier --check .'),
            {
              ...r('R9', 'test', 'bun test tests/a.test.ts'),
              when: 'after the last edit the logs captured',
            },
          ],
        },
      ],
    } as any);
    // Passing receipts collapse into one line naming each.
    const lines = v.split('\n').filter((l) => l.startsWith('- '));
    expect(lines).toEqual([
      '- Checks passed on the submitted content: `bun x tsc --noEmit`, `bun test` (96 pass, 0 fail), `bun run bundle`, `bun x prettier --check .`.',
    ]);
    expect(v).toContain('<sub>From runs on the submitted content.</sub>');
    expect(v).not.toContain('tests/a.test.ts');
  });

  test('a failed receipt keeps the session pass, names failing files and the toolchain', () => {
    const v = validationSection({
      unchecked: [],
      toolchain: ['bun 1.2.0 (.bun-version; this environment runs 1.3.14)'],
      sections: [
        {
          title: 'changes',
          rows: [{ change: 'CH1', where: ['tests/cache.test.ts', 'src/cache.ts (get)'] }],
        },
        {
          title: 'validation',
          rows: [
            {
              check: 'V1',
              kind: 'test',
              outcome: 'failed',
              result: '40 pass; 2 fail; tests/cache.test.ts; tests/other.test.ts',
              cmd: 'bun test',
              when: 'fresh: run on the submitted content',
              editedAfter: [],
            },
            {
              check: 'R4',
              kind: 'test',
              outcome: 'passed',
              result: '42 pass; 0 fail',
              cmd: 'bun test',
              when: 'after the last edit the logs captured',
              editedAfter: [],
              statable: true,
            },
          ],
        },
      ],
    } as any);
    expect(v).toContain(
      'Failing test files: `tests/cache.test.ts` (changed in this PR), `tests/other.test.ts` (not changed in this PR).',
    );
    expect(v).toContain('The repo pins bun 1.2.0');
    expect(v).toContain('passed (42 pass, 0 fail) in the session logs');
    // No lines, no heading.
    expect(validationSection({ unchecked: [], sections: [] } as any)).toBe('');
  });

  test('shown commands drop output redirections', () => {
    expect(shownCommand('bun test > <outside-repo> 2>&1 ; bun test tests/a.ts')).toBe(
      'bun test ; bun test tests/a.ts',
    );
    expect(shownCommand('bun x tsc --noEmit 2>&1')).toBe('bun x tsc --noEmit');
    expect(shownCommand('bun scripts/eval.ts >/dev/null 2>&1')).toBe(
      'bun scripts/eval.ts',
    );
    expect(shownCommand('bun run bundle')).toBe('bun run bundle');
  });

  test('the brief check flags misplaced names, false "new" claims and uncovered rows', () => {
    const b = {
      unchecked: [],
      sections: [
        {
          title: 'changes',
          rows: [
            {
              change: 'CH1',
              where: ['src/comic/providers.ts (ImageJob, artPrompt, matchImages)'],
              newSymbols: ['matchImages'],
            },
            {
              change: 'CH2',
              where: ['src/comic/bible.ts (SeriesBible)'],
              newSymbols: [],
            },
          ],
        },
        {
          title: 'commitMessages',
          rows: [
            {
              ref: '421ce024cc68#1',
              text: 'Codex images are matched to prompts by its final reply.',
              implementedBy: ['src/comic/providers.ts (matchImages)'],
            },
            {
              ref: '421ce024cc68#2',
              text: 'This closes the gap noted in PR #8 for good.',
              implementedBy: [],
            },
          ],
        },
        {
          title: 'tests',
          rows: [{ ref: 'T1', file: 'tests/units.test.ts', titles: ['x'] }],
        },
      ],
    } as any;
    const r = applyBrief(
      [
        '`SeriesBible` matches Codex images to prompts by the final reply. [421ce02#1]',
        '`matchImages` matches Codex images to prompts by the final reply. [421ce02#1, CH1]',
        'The new `ImageJob` type carries prompts and the `previewUrl` field. [CH1]',
        'This closes the gap noted in PR #8. [421ce02#2]',
        'This sentence has no tag and states something about the code.',
      ].join('\n\n'),
      b,
    );
    // Misplaced: the cited sentence's code is in providers.ts, and SeriesBible lives elsewhere.
    expect(r.unbackedNames).toEqual([
      {
        sentence: '`SeriesBible` matches Codex images to prompts by the final reply.',
        names: ['SeriesBible'],
      },
    ]);
    expect(
      r.flags
        .filter((f) => !f.sentence.startsWith('(no '))
        .map((f) => [f.severity, f.problem.slice(0, 30)]),
    ).toEqual([
      ['fix', '`ImageJob` already existed (no'],
      ['check', 'only a commit message says thi'],
    ]);
    expect(r.untagged).toEqual([
      'This sentence has no tag and states something about the code.',
    ]);
    expect(r.unknownRefs).toEqual([]);
    expect(r.uncovered).toEqual([
      'CH2: src/comic/bible.ts (SeriesBible)',
      'T1: tests/units.test.ts',
    ]);
  });

  test('with several commits, changes follow commits and messages stay with their commit', () => {
    const { claudeHome, cli } = setup();
    const repo = makeRepo();
    new ClaudeLog(repo.root)
      .prompt('Add greet and a limit')
      .write(join(repo.root, 'src/greet.ts'), GREET)
      .write(join(repo.root, 'src/limit.ts'), MANUAL)
      .save(claudeHome, 'commits');
    mkdirSync(join(repo.root, 'src'), { recursive: true });
    writeFileSync(join(repo.root, 'src/greet.ts'), GREET);
    git(repo.root, ['add', '.']);
    git(repo.root, [
      'commit',
      '-q',
      '-m',
      'feat: greet',
      '-m',
      'Found while dogfooding. The eval now shows 12/12 checks pass.',
    ]);
    writeFileSync(join(repo.root, 'src/limit.ts'), MANUAL);
    git(repo.root, ['add', '.']);
    git(repo.root, [
      'commit',
      '-q',
      '-m',
      'feat: limit',
      '-m',
      'Requested by a reviewer.',
    ]);
    const r = cli(repo.root, '--json', 'digest', '--offline');
    const b = cli(repo.root, '--json', 'query', 'brief', '--run', r.json.run);
    const sec = (t: string) => b.json.sections.find((x: any) => x.title === t).rows;
    const changes = sec('changes');
    expect(changes).toHaveLength(2);
    expect(
      changes.every((c: any) => c.groupedBy === 'commit' && c.commits.length === 1),
    ).toBe(true);
    const msgs = sec('commitMessages');
    const dogfood = msgs.find((m: any) => m.text === 'Found while dogfooding.');
    const greetCommit = changes.find((c: any) => c.where[0].startsWith('src/greet.ts'))
      .commits[0];
    // Each sentence is its commit's; the subject is a row of its own, ref'd by the sha.
    expect(dogfood.ref).toBe(`${greetCommit}#1`);
    expect(msgs.find((m: any) => m.ref === greetCommit).text).toBe('feat: greet');
    expect(msgs.some((m: any) => String(m.ref).startsWith('commit:'))).toBe(false);
    // A result reported only in the message is listed as asserted, not run.
    const asserted = sec('validation').find((v: any) => v.kind === 'commit message');
    expect(asserted).toMatchObject({
      outcome: 'asserted',
      cmd: 'The eval now shows 12/12 checks pass.',
    });
    expect(msgs.some((m: any) => m.text.includes('12/12'))).toBe(false);
  });

  test('commit messages split into attributable sentences; result claims are marked', () => {
    expect(
      commitSentences(
        'Found while dogfooding this PR.\n\nTwo causes:\n- A turn kept old prompts. Now only edits count.\n- Commits in output counted.\n\nCo-Authored-By: Someone <a@b.c>',
      ),
    ).toEqual([
      'Found while dogfooding this PR.',
      'Two causes:',
      'A turn kept old prompts.',
      'Now only edits count.',
      'Commits in output counted.',
    ]);
  });

  test('changed lines are credited to the definition they sit in, not the one git names', () => {
    const patch = [
      'diff --git a/src/b.ts b/src/b.ts',
      '--- a/src/b.ts',
      '+++ b/src/b.ts',
      '@@ -10,6 +10,7 @@ export function testOutputFailed(out: string) {',
      ' }',
      ' ',
      ' export function testSegment(cmd: string) {',
      '-  return cmd;',
      '+  const c = cmd.trim();',
      '+  return c;',
      ' }',
    ].join('\n');
    const [h] = patchHunks(patch);
    expect(h!.scope).toBe('testOutputFailed');
    expect(h!.touched).toEqual(['testSegment']);
  });

  test('symbols are read from definitions in common languages', () => {
    expect(definedSymbol('export function chooseProvider(opts) {')).toBe(
      'chooseProvider',
    );
    expect(definedSymbol('export const leadingCd = (cmd: string) => {')).toBe(
      'leadingCd',
    );
    expect(definedSymbol('  async renderCmd(run: Run): Promise<void> {')).toBe(
      'renderCmd',
    );
    expect(definedSymbol('def parse_lines(text):')).toBe('parse_lines');
    expect(definedSymbol('func (s *Server) Handle(w http.ResponseWriter) {')).toBe(
      'Handle',
    );
    expect(definedSymbol('  if (x) {')).toBeUndefined();
    expect(definedSymbol('  return foo(bar);')).toBeUndefined();
  });

  test('graph construction is deterministic', () => {
    const { repo, cli } = scenario();
    const a = cli(repo.root, '--json', 'digest', '--offline');
    const b = cli(repo.root, '--json', 'digest', '--offline');
    expect(readFileSync(join(a.json.runDir, 'evidence-graph.json'), 'utf8')).toBe(
      readFileSync(join(b.json.runDir, 'evidence-graph.json'), 'utf8'),
    );
  });

  test('a missing engine leaves the digest intact and says so', () => {
    const { repo, cli, env } = scenario();
    // The scenario's isolated agent homes, not process.env: with the developer's
    // own Codex, Gemini and other session stores in reach, digest scanned all of
    // them and outlasted the test's time limit on a machine with many sessions.
    const r = spawnSync(
      PROGRAM[0]!,
      [...PROGRAM.slice(1), '--json', 'digest', '--offline'],
      {
        cwd: repo.root,
        env: {
          ...env,
          TRACETOON_RELATE_WASM: join(tempDir(), 'missing.wasm'),
          CLAUDE_CONFIG_DIR: tempDir(),
        },
        encoding: 'utf8',
        windowsHide: true,
        timeout: SPAWN_LIMIT_MS,
        killSignal: 'SIGKILL',
      },
    );
    expect(r.status).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.notes.join(' ')).toContain('Evidence graph unavailable');
    expect(existsSync(join(out.runDir, 'evidence-graph.json'))).toBe(false);
    const q = cli(repo.root, 'query', 'outline', '--run', out.run);
    expect(q.code).toBe(1);
    expect(q.stderr).toContain('no evidence graph');
  });
});

describe('patch hunks', () => {
  test('reads hunk bodies by header counts and records patch line ranges', () => {
    const patch = [
      'diff --git a/a.sql b/a.sql',
      'index 1..2 100644',
      '--- a/a.sql',
      '+++ b/a.sql',
      '@@ -1,3 +1,3 @@ CREATE TABLE t',
      ' keep',
      '--- removed comment line',
      '+++ added line that looks like a header',
      ' tail',
      '@@ -10 +10,2 @@',
      '-old',
      '+new one',
      '+new two',
      '\\ No newline at end of file',
      'diff --git a/b.ts b/b.ts',
      '--- /dev/null',
      '+++ b/b.ts',
      '@@ -0,0 +1 @@',
      '+export const b = 1;',
      '',
    ].join('\n');
    const hunks = patchHunks(patch);
    expect(
      hunks.map((h) => [h.id, h.file, h.diff, h.start, h.end, h.added, h.removed]),
    ).toEqual([
      ['H1', 'a.sql', 'diff:5-9', 1, 3, 1, 1],
      ['H2', 'a.sql', 'diff:10-14', 10, 11, 2, 1],
      ['H3', 'b.ts', 'diff:18-19', 1, 1, 1, 0],
    ]);
    expect(hunks[0]!.context).toBe('CREATE TABLE t');
    expect([...hunks[0]!.lines]).toEqual(['++ added line that looks like a header']);
  });
});

describe('toon', () => {
  test('quotes only what could be misread', () => {
    expect(
      toToon([
        {
          title: 'rows',
          columns: ['a', 'b', 'c', 'd'],
          rows: [
            { a: 'plain', b: ['S1', 'D2'], c: 'x, y: "z"', d: 12 },
            { a: '42', b: [], c: null, d: true },
          ],
        },
      ]),
    ).toBe('rows[2]{a,b,c,d}:\n  plain,S1 D2,"x, y: \\"z\\"",12\n  "42","",null,true\n');
    const many = {
      title: 'r',
      columns: ['n'],
      rows: Array.from({ length: 5 }, (_, n) => ({ n })),
    };
    expect(toToon([many], { rowCap: 2 })).toContain('# 3 more rows not shown');
  });
});

describe('graph-derived evidence in checks, budgets, notes and review', () => {
  const run = (over: Partial<Run>): Run => ({
    id: 'R1',
    t: '2026-10-24T01:00:00Z',
    cmd: 'bun test',
    kind: 'test',
    outcome: 'passed',
    basis: 'exit status',
    summary: ['9 pass', '0 fail'],
    revision: 'before later edits',
    ...over,
  });
  const claimDigest = (runs: Run[]): ClaimInput['digest'] => ({
    pr: {
      base: 'main',
      head: 'feature',
      mergeBase: 'abc',
      usedWorkingTree: false,
      commits: [],
    },
    files: [
      {
        path: 'src/a.ts',
        role: 'behavior',
        added: 3,
        removed: 0,
        sessions: [],
        unmatchedLines: 0,
      },
      {
        path: 'README.md',
        role: 'docs',
        added: 1,
        removed: 0,
        sessions: [],
        unmatchedLines: 0,
      },
    ],
    sessions: [
      {
        ref: 'h:1',
        agent: 'Claude Code',
        models: [],
        span: {},
        usage: null,
        score: 1,
        band: 'included',
        reasons: [],
        prompts: [],
        delegations: [],
        commitsMade: [],
        plans: [],
        artifacts: [],
        decisions: [],
        commands: [],
        runs,
        milestones: [],
        filesEdited: [],
        discardedEdits: 0,
        unknownRecordTypes: {},
      },
    ],
  });

  test('a stale run names the files it did not see', () => {
    const [docs] = checkClaims({
      title: 't',
      body: 'The tests pass.',
      digest: claimDigest([run({ laterEdits: ['README.md'] })]),
    });
    expect(docs!.state).toBe('not established');
    expect(docs!.detail).toBe(
      'R1 passed, but README.md changed afterwards (documentation only); qualify it as a result from before that edit, or cite a later run.',
    );
    const [code] = checkClaims({
      title: 't',
      body: 'The tests pass.',
      digest: claimDigest([run({ laterEdits: ['README.md', 'src/a.ts'] })]),
    });
    expect(code!.detail).toContain('README.md, src/a.ts changed afterwards; qualify');
    const [legacy] = checkClaims({
      title: 't',
      body: 'The tests pass.',
      digest: claimDigest([run({})]),
    });
    expect(legacy!.detail).toContain('files in the PR changed afterwards');
  });

  test('relevance keeps the facts that explain the PR and the runs that matter', () => {
    const { repo, cli } = scenario();
    const r = cli(repo.root, '--json', 'digest', '--offline');
    const full = JSON.parse(
      readFileSync(join(r.json.runDir, 'digest-full.json'), 'utf8'),
    );
    // Pad an unrelated chatter prompt and many unrelated runs to force trimming.
    const s = full.sessions[0];
    s.prompts.push({ id: 'S9', text: 'chatter '.repeat(400), ledToEdits: false });
    s.prompts.forEach((p: any) => (p.text = p.text + ' detail'.repeat(60)));
    // Thirty later, unrelated runs: recency alone would push R1 and R2 out.
    for (let i = 0; i < 30; i++)
      s.runs.push({
        ...s.runs[0],
        id: `R${100 + i}`,
        cmd: `bun test tests/x${i}.ts`,
        t: '2099-01-01T00:00:00Z',
      });
    const relevance = { S1: 6, S2: 6, S9: 0, R1: 4, R2: 6 } as Record<string, number>;
    const fixed = compactDigest(full, 900);
    const ranked = compactDigest(full, 900, relevance);
    const ids = (d: TraceDigest) => d.sessions[0]!.runs.map((x) => x.id);
    expect(ids(fixed)).not.toContain('R1');
    expect(ids(fixed)).not.toContain('R2');
    expect(ids(ranked)).toEqual(expect.arrayContaining(['R1', 'R2']));
    const text = (d: TraceDigest, id: string) =>
      d.sessions[0]!.prompts.find((p) => p.id === id)?.text.length ?? 0;
    expect(text(ranked, 'S1')).toBeGreaterThan(text(fixed, 'S1'));
    expect(ranked.truncated.join(' ')).toContain('most relevant');
  });

  test('evidence notes and the review packet carry graph provenance', () => {
    const { repo, cli } = scenario();
    const r = cli(repo.root, '--json', 'digest', '--offline');
    const notes = readFileSync(join(r.json.runDir, 'evidence-notes.md'), 'utf8');
    // The first thing a drafter reads points it at the brief.
    expect(notes.split('\n').slice(0, 4).join('\n')).toContain(
      'Draft from the evidence brief below (`tracetoon query brief`)',
    );
    expect(notes).toContain('## Where each change came from (evidence graph)');
    const prepared = cli(repo.root, '--json', 'prepare', '--drafter-model', 'main', '--offline');
    expect(Object.keys(prepared.json).slice(0, 3)).toEqual(['run', 'next', 'brief']);
    // The brief itself is embedded, so a drafter that never queries still sees it.
    expect(prepared.json.brief).toContain('changes[');
    expect(prepared.json.brief).toContain('src/greet.ts (greet)');
    expect(prepared.json.brief).not.toContain('avoid[');
    expect(prepared.json.brief).toContain('process[');
    expect(notes).toContain('## Evidence brief (`tracetoon query brief`)');
    expect(prepared.json.next).toContain(
      `tracetoon query brief --run ${prepared.json.run}`,
    );
    expect(notes).toContain(
      '- src/greet.ts: S1; checks after its last captured edit: R2:failed, R1:passed',
    );
    expect(notes).toContain(
      '- src/farewell.ts: S2; no check captured after its last edit',
    );
    const leads = JSON.parse(
      readFileSync(join(r.json.runDir, 'graph-review.json'), 'utf8'),
    );
    const base = {
      title: 't',
      body: 'b',
      guidance: { sha256: 'g', status: 'complete', issues: [] } as any,
      digest: JSON.parse(readFileSync(r.json.digestPath, 'utf8')),
      diffSha256: 'd',
      headSha: 'h',
    };
    const without = reviewInput(base);
    const withLeads = reviewInput({ ...base, graphLeads: leads });
    expect(withLeads.fingerprint).not.toBe(without.fingerprint);
    expect(withLeads.graphLeads!.unexplained[0]!.file).toBe('src/manual.ts');
    expect(withLeads.artifacts).toContain('evidence-graph.json');
  });
});

describe('ambiguous sessions', () => {
  test('never supply provenance or explain hunks', () => {
    const N = (label: any, id: string, props: Record<string, any>) => ({
      label,
      id,
      props,
    });
    const R = (type: any, from: [any, string], to: [any, string], props?: any) => ({
      type,
      from: { label: from[0], id: from[1] },
      to: { label: to[0], id: to[1] },
      ...(props ? { props } : {}),
    });
    const graph: EvidenceGraph = {
      schema: GRAPH_SCHEMA,
      nodes: [
        N('Session', 'h:in', { band: 'included', agent: 'a', score: 1, title: null }),
        N('Session', 'h:amb', { band: 'ambiguous', agent: 'a', score: 0.3, title: null }),
        N('Prompt', 'S1', {
          t: '1',
          text: 'ours',
          pushback: false,
          ledToEdits: true,
          session: 'h:in',
        }),
        N('Prompt', 'S2', {
          t: '2',
          text: 'other work',
          pushback: false,
          ledToEdits: true,
          session: 'h:amb',
        }),
        N('File', 'src/a.ts', {
          role: 'behavior',
          inPr: true,
          added: 2,
          removed: 0,
          unmatched: 0,
        }),
        N('File', 'src/b.ts', {
          role: 'behavior',
          inPr: true,
          added: 1,
          removed: 0,
          unmatched: 0,
        }),
        N('Hunk', 'H1', {
          file: 'src/a.ts',
          start: 1,
          end: 2,
          added: 2,
          removed: 0,
          diff: 'diff:5-7',
          context: null,
        }),
        N('Hunk', 'H2', {
          file: 'src/b.ts',
          start: 1,
          end: 1,
          added: 1,
          removed: 0,
          diff: 'diff:12-13',
          context: null,
        }),
        N('Edit', 'E1', {
          t: '1',
          file: 'src/a.ts',
          added: 2,
          removed: 0,
          surviving: 2,
          inPr: true,
          via: null,
          session: 'h:in',
        }),
        N('Edit', 'E2', {
          t: '2',
          file: 'src/b.ts',
          added: 1,
          removed: 0,
          surviving: 1,
          inPr: true,
          via: null,
          session: 'h:amb',
        }),
      ],
      rels: [
        R('IN_SESSION', ['Prompt', 'S1'], ['Session', 'h:in']),
        R('IN_SESSION', ['Prompt', 'S2'], ['Session', 'h:amb']),
        R('IN_SESSION', ['Edit', 'E1'], ['Session', 'h:in']),
        R('IN_SESSION', ['Edit', 'E2'], ['Session', 'h:amb']),
        R('IN_TURN', ['Edit', 'E1'], ['Prompt', 'S1']),
        R('IN_TURN', ['Edit', 'E2'], ['Prompt', 'S2']),
        R('EDITS', ['Edit', 'E1'], ['File', 'src/a.ts']),
        R('EDITS', ['Edit', 'E2'], ['File', 'src/b.ts']),
        R('OF', ['Hunk', 'H1'], ['File', 'src/a.ts']),
        R('OF', ['Hunk', 'H2'], ['File', 'src/b.ts']),
        R('SURVIVES_IN', ['Edit', 'E1'], ['Hunk', 'H1'], { lines: 2 }),
        R('SURVIVES_IN', ['Edit', 'E2'], ['Hunk', 'H2'], { lines: 1 }),
      ],
      stats: { nodes: 10, rels: 12, hunks: 2, linkedHunks: 2, edits: 2, deadEndEdits: 0 },
    };
    const derived = deriveFromGraphJson(graph);
    expect(derived.fileFacts).toEqual({ 'src/a.ts': ['S1'] });
    expect(derived.review.unexplained.map((h) => h.diff)).toEqual(['diff:12-13']);
    const why = withGraph(graph, (g) => findQuery('why')!.run(g, ['src/b.ts']));
    expect(why[0]!.rows).toEqual([]);
    // An edit from an ambiguous session doesn't explain its hunk.
    expect(why[1]).toMatchObject({
      title: 'hunks',
      rows: [{ hunk: 'H2', explained: 'no captured edit; read the patch' }],
    });
  });
});

describe('the brief states recorded process and behavior', () => {
  const N = (label: any, id: string, props: Record<string, any>) => ({
    label,
    id,
    props,
  });
  const R = (type: any, from: [any, string], to: [any, string], props?: any) => ({
    type,
    from: { label: from[0], id: from[1] },
    to: { label: to[0], id: to[1] },
    ...(props ? { props } : {}),
  });
  const t = (n: number) => `2026-01-01T00:00:${String(n).padStart(2, '0')}.000Z`;
  const run = (id: string, n: number, kind: string, outcome: string, revision: string) =>
    N('Run', id, {
      t: t(n),
      cmd: kind === 'test' ? 'bun test' : 'bun x tsc --noEmit',
      kind,
      outcome,
      revision,
      summary:
        kind === 'test'
          ? outcome === 'failed'
            ? ['2 pass', '1 fail']
            : ['3 pass', '0 fail']
          : [],
      when: revision,
      session: 'h:s',
    });
  const file = (id: string) =>
    N('File', id, { role: 'behavior', inPr: true, added: 2, removed: 1, unmatched: 0 });
  const hunk = (id: string, f: string, diff: string, conds: string[]) =>
    N('Hunk', id, {
      file: f,
      start: 1,
      end: 2,
      added: 2,
      removed: 1,
      diff,
      context: null,
      touched: [],
      branches: conds.length,
      fresh: [],
      pairs: [],
      conds,
      tests: [],
      words: [],
    });
  /**
   * S1 is an earlier PR's turn (a dead-end edit, a decision); S2 sets up the
   * work (a plan sent back); S3 makes it (a second plan approved, a decision
   * whose recorded answer is cut off, a surviving edit), then a commit and a
   * passing test after it. A typecheck receipt replaces the typecheck log run.
   */
  const graph: EvidenceGraph = {
    schema: GRAPH_SCHEMA,
    nodes: [
      N('Session', 'h:s', {
        band: 'included',
        agent: 'Claude Code',
        score: 1,
        title: null,
        failedCommands: 2,
        failedCommand: 'git push',
        firstPromptT: t(1),
      }),
      N('Prompt', 'S1', {
        t: t(1),
        text: 'Earlier work',
        pushback: false,
        session: 'h:s',
      }),
      N('Prompt', 'S2', {
        t: t(2),
        text: 'Plan the limit',
        pushback: false,
        session: 'h:s',
      }),
      N('Prompt', 'S3', { t: t(3), text: 'Go ahead', pushback: false, session: 'h:s' }),
      N('Decision', 'D0', { t: t(1), text: 'Old question', session: 'h:s' }),
      N('Decision', 'D1', {
        t: t(3),
        text: 'Which limit? = "12, unless the…"',
        answers: 'Which limit? = "12, unless the…"',
        truncated: true,
        session: 'h:s',
      }),
      N('Plan', 'P1', {
        t: t(2),
        approved: false,
        text: 'Limit v1',
        excerpt: 'Limit v1',
        session: 'h:s',
      }),
      N('Plan', 'P2', {
        t: t(3),
        approved: true,
        text: 'Limit v2',
        excerpt: 'Limit v2',
        session: 'h:s',
      }),
      file('src/a.ts'),
      file('src/b.ts'),
      hunk('H1', 'src/a.ts', 'diff:5-9', [
        '+ if (!cmd) return;',
        'if (n >= 10) → if (n >= 12)',
        '- if (legacy)',
      ]),
      hunk('H2', 'src/b.ts', 'diff:12-14', []),
      N('Edit', 'E0', {
        t: t(1),
        file: 'src/old.ts',
        added: 1,
        removed: 0,
        surviving: 0,
        inPr: false,
        via: null,
        session: 'h:s',
      }),
      N('Edit', 'E1', {
        t: t(3),
        file: 'src/a.ts',
        added: 2,
        removed: 1,
        surviving: 2,
        inPr: true,
        via: null,
        session: 'h:s',
      }),
      N('Commit', 'abc123def456', { subject: 'feat: limit', body: null, t: t(4) }),
      run('R1', 3, 'test', 'failed', 'before later edits'),
      run('R2', 5, 'test', 'passed', 'no later edits seen'),
      run('R3', 5, 'typecheck', 'passed', 'no later edits seen'),
      N('Receipt', 'V1', {
        cmd: 'bun x tsc --noEmit',
        kind: 'typecheck',
        outcome: 'passed',
        summary: [],
        when: 'fresh: run on the submitted content',
      }),
      N('Change', 'CH1', {
        key: 'prompt:S3',
        files: ['src/a.ts'],
        roles: ['behavior'],
        symbols: [],
        added: 2,
        removed: 1,
        branches: 2,
      }),
      N('Change', 'CH2', {
        key: 'dir:src',
        files: ['src/b.ts'],
        roles: ['behavior'],
        symbols: [],
        added: 2,
        removed: 1,
        branches: 0,
      }),
    ],
    rels: [
      ...['S1', 'S2', 'S3'].map((p) =>
        R('IN_SESSION', ['Prompt', p], ['Session', 'h:s']),
      ),
      ...['E0', 'E1'].map((e) => R('IN_SESSION', ['Edit', e], ['Session', 'h:s'])),
      ...['R1', 'R2', 'R3'].map((r) => R('IN_SESSION', ['Run', r], ['Session', 'h:s'])),
      R('IN_TURN', ['Edit', 'E0'], ['Prompt', 'S1']),
      R('IN_TURN', ['Decision', 'D0'], ['Prompt', 'S1']),
      R('IN_TURN', ['Plan', 'P1'], ['Prompt', 'S2']),
      R('IN_TURN', ['Plan', 'P2'], ['Prompt', 'S3']),
      R('IN_TURN', ['Decision', 'D1'], ['Prompt', 'S3']),
      R('IN_TURN', ['Edit', 'E1'], ['Prompt', 'S3']),
      R('IN_TURN', ['Run', 'R1'], ['Prompt', 'S3']),
      R('IN_TURN', ['Run', 'R2'], ['Prompt', 'S3']),
      R('IN_TURN', ['Run', 'R3'], ['Prompt', 'S3']),
      R('MADE', ['Session', 'h:s'], ['Commit', 'abc123def456']),
      R('EDITS', ['Edit', 'E1'], ['File', 'src/a.ts']),
      R('TOUCHES', ['Commit', 'abc123def456'], ['File', 'src/b.ts']),
      R('OF', ['Hunk', 'H1'], ['File', 'src/a.ts']),
      R('OF', ['Hunk', 'H2'], ['File', 'src/b.ts']),
      R('SURVIVES_IN', ['Edit', 'E1'], ['Hunk', 'H1'], { lines: 2 }),
      R('HAS', ['Change', 'CH1'], ['Hunk', 'H1']),
      R('HAS', ['Change', 'CH2'], ['Hunk', 'H2']),
      R('ASKED_BY', ['Change', 'CH1'], ['Prompt', 'S3'], {
        how: 'its edits survive here',
      }),
    ],
    stats: { nodes: 0, rels: 0, hunks: 2, linkedHunks: 1, edits: 2, deadEndEdits: 1 },
  };
  const b = withGraph(graph, (g) => briefParts(g));
  const sec = (title: string) => b.sections.find((s) => s.title === title)!.rows;

  test('an added file copying a base file is a housekeeping row, not new content', () => {
    const copied = {
      ...graph,
      nodes: graph.nodes.map((n: any) =>
        n.label === 'File' && n.id === 'src/b.ts'
          ? { ...n, props: { ...n.props, copyOf: 'lib/b.ts' } }
          : n,
      ),
    };
    const hk = withGraph(copied, (g) => briefParts(g)).sections.find(
      (x) => x.title === 'housekeeping',
    )!.rows;
    expect(hk).toContainEqual({
      ref: expect.stringMatching(/^HK\d+$/),
      what: 'copy of lib/b.ts, not new content (byte-identical to the base file)',
      files: ['src/b.ts'],
    });
  });

  test('no avoid rules and no instructions: only open limits, and none claiming a change was unrequested', () => {
    expect(b.sections.map((s) => s.title)).toEqual([
      'limits',
      'doNotSay',
      'changes',
      'behaviors',
      'process',
      'requests',
      'background',
      'commitMessages',
      'tests',
      'housekeeping',
      'validation',
      'headScan',
    ]);
    // No "no request was recorded" row: requests are read from attributed turns only.
    expect(sec('limits').map((l) => [l.kind, l.change, l.limit])).toEqual([
      // A failed push is an open point: what reached the remote isn't recorded.
      [
        'open',
        null,
        "`git push` failed in the Claude Code session; whether or how the work was then published or pushed isn't recorded.",
      ],
    ]);
  });

  test('a check passed on the submitted content retires "no pass after the last commit"', () => {
    // Every logged pass before the commit, and an edit after them, no receipt:
    // the limit holds. (A pass with no edit before the commit covers it.)
    const stale: EvidenceGraph = structuredClone(graph);
    for (const id of ['R2', 'R3']) stale.nodes.find((n) => n.id === id)!.props.t = t(3);
    stale.nodes.find((n) => n.id === 'E1')!.props.t = '2026-01-01T00:00:03.500Z';
    stale.nodes = stale.nodes.filter((n) => n.id !== 'V1');
    const limitText = (p: { sections: { title: string; rows: any[] }[] }) =>
      p.sections.find((s) => s.title === 'limits')!.rows.map((l) => String(l.limit));
    const factText = (p: { sections: { title: string; rows: any[] }[] }) =>
      p.sections
        .find((s) => s.title === 'process')!
        .rows.map((r) => String(r.fact))
        .join('\n');
    const before = withGraph(stale, (g) => briefParts(g));
    expect(before.freshPass).toBe(false);
    expect(limitText(before).some((l) => l.startsWith('No passing check run'))).toBe(
      true,
    );
    // A receipt in the run folder (read when the brief is read) drops the row
    // and any process clause saying the same.
    const fresh = withGraph(stale, (g) => briefParts(g, { freshPass: true }));
    expect(fresh.freshPass).toBe(true);
    expect(limitText(fresh).some((l) => /No passing check run/.test(l))).toBe(false);
    expect(factText(fresh)).not.toMatch(
      /no pass(ing run recorded)? after the last commit/,
    );
    // So does a passing receipt already in the graph.
    const withReceipt: EvidenceGraph = structuredClone(stale);
    withReceipt.nodes.push(graph.nodes.find((n) => n.id === 'V1')!);
    const receipted = withGraph(withReceipt, (g) => briefParts(g));
    expect(receipted.freshPass).toBe(true);
    expect(limitText(receipted).some((l) => /No passing check run/.test(l))).toBe(false);
    // Render flags a copied limit next to the fresh passes.
    const r = applyBrief(
      'No passing check run was recorded after the last commit. [CH1]',
      fresh,
    );
    expect(r.flags.map((f) => [f.severity, f.problem])).toContainEqual([
      'fix',
      'the Validation section shows fresh passing checks run by `tracetoon check` on the submitted content; drop or narrow this sentence.',
    ]);
    // Without a fresh pass the sentence is the open point, not a flag.
    expect(
      applyBrief(
        'No passing check run was recorded after the last commit. [CH1]',
        before,
      ).flags.filter((f) => /fresh passing checks/.test(f.problem)),
    ).toEqual([]);
  });

  test('a file with no recognized pass is scoped to what Tracetoon read, naming later commands', () => {
    // No pass at all, and the session ran commands Tracetoon does not classify after the edit.
    const g: EvidenceGraph = structuredClone(graph);
    g.nodes = g.nodes.filter((n) => !['R2', 'R3', 'V1'].includes(n.id));
    const s = g.nodes.find((n) => n.id === 'h:s')!;
    s.props.lateCmds = ['./target/debug/pingpong 10', 'make smoke-local'];
    s.props.lateT = [t(2), t(6)];
    const p = withGraph(g, (e) => briefParts(e));
    const limits = p.sections
      .find((x) => x.title === 'limits')!
      .rows.map((l) => String(l.limit));
    expect(limits).toContainEqual(
      'The session logs show no passing test, build, lint or typecheck run after the last captured edit of src/a.ts; after that edit the session ran other commands: `make smoke-local`.',
    );
    expect(limits.join('\n')).not.toMatch(/^No recorded passing/m);
    expect(p.sections.find((x) => x.title === 'otherRuns')!.rows).toEqual([
      { cmd: 'make smoke-local', after: 'last captured edit of src/a.ts' },
    ]);
    // Validation says what Tracetoon could read and lists the later commands.
    const also =
      '- After the last captured edit the session also ran `make smoke-local`, which are not classified as checks.';
    // An earlier failure, before the edit, is shown; the later command follows it.
    expect(validationSection(p)).toContain('- `bun test`: failed (2 pass, 1 fail)');
    expect(validationSection(p)).toContain(also);
    g.nodes = g.nodes.filter((n) => n.id !== 'R1');
    const none = withGraph(g, (e) => briefParts(e));
    const v = validationSection(none);
    // No empty-state line: "no check appears" read as a session-wide fact.
    expect(v).not.toContain('No test, typecheck or lint run appears');
    expect(v).toContain(also);
    expect(v).not.toMatch(/was recorded in the captured sessions/);
    // Without later commands: the scoped line only, and no otherRuns section.
    delete s.props.lateCmds;
    delete s.props.lateT;
    const q = withGraph(g, (e) => briefParts(e));
    expect(q.sections.some((x) => x.title === 'otherRuns')).toBe(false);
    expect(validationSection(q)).not.toContain('also ran');
  });

  test('session history stays beside a fresh pass: the last run preceded the final edit', () => {
    const g: EvidenceGraph = structuredClone(graph);
    g.nodes = g.nodes.filter((n) => !['R2', 'R3', 'V1'].includes(n.id));
    const limits = (fresh: boolean) =>
      withGraph(g, (e) => briefParts(e, { freshPass: fresh }))
        .sections.find((x) => x.title === 'limits')!
        .rows.map((l) => String(l.limit));
    const row = limits(true).find((l) => /^The session's last /.test(l));
    expect(row).toMatch(
      /^The session's last test run \(R1\) came before the final edits to src\/a\.ts\b/,
    );
    expect(row).not.toMatch(/Tracetoon/);
    // Without a fresh pass the scoped no-pass row says it instead.
    expect(limits(false).some((l) => /^The session's last /.test(l))).toBe(false);
  });

  test('a pass just before the commit covers it in the process rows', () => {
    // R2 passes after the last edit and before the commit, with nothing edited in between.
    const g: EvidenceGraph = structuredClone(graph);
    g.nodes = g.nodes.filter((n) => !['V1', 'R3'].includes(n.id));
    g.nodes.find((n) => n.id === 'R2')!.props.t = '2026-01-01T00:00:03.500Z';
    const p = withGraph(g, (e) => briefParts(e));
    const facts = p.sections
      .find((x) => x.title === 'process')!
      .rows.map((r) => String(r.fact))
      .join('\n');
    expect(facts).toContain(
      'R2 passed before the last commit with no captured edit in between',
    );
    expect(facts).not.toMatch(/no pass(ing run recorded)? after the last commit/);
    const limits = p.sections.find((x) => x.title === 'limits')!.rows;
    expect(limits.some((l) => /No passing check run/.test(String(l.limit)))).toBe(false);
    // The same turn ran the suite (its own result lines) and made the commit:
    // the run is on the committed content, so no "historical" open point.
    expect(limits.some((l) => /historical session run/.test(String(l.limit)))).toBe(
      false,
    );
    // A user turn between the pass and the commit: no captured edit came
    // between, so still no "historical session run" point (it invited hedging).
    g.nodes.push(
      N('Prompt', 'S4', {
        t: '2026-01-01T00:00:03.700Z',
        text: 'Now commit it',
        pushback: false,
        session: 'h:s',
      }),
    );
    g.rels.push(R('IN_SESSION', ['Prompt', 'S4'], ['Session', 'h:s']));
    const later = withGraph(g, (e) => briefParts(e));
    expect(
      later.sections
        .find((x) => x.title === 'limits')!
        .rows.some((l) => /historical session run/.test(String(l.limit))),
    ).toBe(false);
  });

  test("requests are this PR's turns only; a cut-off record is marked", () => {
    expect(sec('requests').map((r) => [r.ref, r.truncated])).toEqual([
      ['S3', null],
      ['D1', true],
      ['P2', null],
    ]);
    expect(sec('requests')[2]!.kind).toBe('plan (approved) in the turn of S3');
    // A bare "go ahead" is the goal, shown as the request it continues; no
    // "first"/"later request" labels.
    expect(sec('requests')[0]!.kind).toMatch(
      /^goal \(the user's "Go ahead" continues S1/,
    );
    expect(sec('requests')[0]!.text).toBe('Earlier work');
  });

  test('background: the session goal and earlier plans and decisions, outside requests', () => {
    expect(sec('background').map((r) => [r.ref, r.kind, r.text])).toEqual([
      ['S1', 'why this work started', '(shown under requests as the goal, S3)'],
      // At most three rows: the goal, the latest plan, then the latest decision.
      ['D0', 'earlier decision in the session', 'Old question'],
      ['P1', 'earlier plan (not approved as written) in the session', 'Limit v1'],
    ]);
    // An earlier prompt the digest did not keep: S1 is only the earliest kept.
    const earlier = {
      ...graph,
      nodes: graph.nodes.map((n: any) =>
        n.label === 'Session' ? { ...n, props: { ...n.props, firstPromptT: t(0) } } : n,
      ),
    };
    const bg = withGraph(earlier, (e) => briefParts(e)).sections.find(
      (x) => x.title === 'background',
    )!.rows;
    expect(String(bg[0]!.kind)).toBe('why this work started');
    // Optional context: refs render accepts, never required for coverage.
    const r = applyBrief(
      'The limit is now 12. [CH1]\n\nIt started from earlier work. [S1]',
      b,
    );
    expect(r.unknownRefs).toEqual([]);
    expect(r.uncovered.filter((u) => /^(S1|D0|P1)\b/.test(u))).toEqual([]);
    expect(
      applyBrief('The limit is now 12. [CH1]', b).uncovered.filter((u) =>
        /^(S1|D0|P1)\b/.test(u),
      ),
    ).toEqual([]);
  });

  test('background: at most three rows, clipped text, acknowledgments are no goal', () => {
    const more: EvidenceGraph = structuredClone(graph);
    more.nodes.find((n) => n.id === 'S1')!.props.text = 'go ahead';
    more.nodes.find((n) => n.id === 'S2')!.props.text =
      `Plan the limit ${'x'.repeat(2000)}`;
    for (const i of [5, 6, 7, 8]) {
      more.nodes.push(
        N('Decision', `D${i}`, {
          t: t(2),
          text: `Q${i} ${'y'.repeat(500)}`,
          session: 'h:s',
        }),
      );
      more.rels.push(R('IN_TURN', ['Decision', `D${i}`], ['Prompt', 'S2']));
    }
    const rows = withGraph(more, (g) => briefParts(g)).sections.find(
      (s) => s.title === 'background',
    )!.rows;
    expect(rows.map((r) => r.ref)).toEqual(['S2', 'D8', 'P1']);
    // The bare goal ("Go ahead") shows S2's text, clipped.
    const goal = withGraph(more, (g) => briefParts(g)).sections.find(
      (s) => s.title === 'requests',
    )!.rows[0]!;
    expect(String(goal.text).length).toBe(1500);
    expect(String(goal.text).endsWith('…')).toBe(true);
    // With no earlier plan, the latest decision, clipped.
    more.nodes = more.nodes.filter((n) => n.id !== 'P1');
    more.rels = more.rels.filter((r) => r.from.id !== 'P1');
    const noPlan = withGraph(more, (g) => briefParts(g)).sections.find(
      (s) => s.title === 'background',
    )!.rows;
    expect(noPlan.map((r) => r.ref)).toEqual(['S2', 'D7', 'D8']);
    expect(String(noPlan[2]!.text).length).toBe(400);
  });

  test('background: plans and decisions of a session with no captured prompt still show', () => {
    // The session's opening prompt is missing from the log (cut off or
    // redacted): its plan and decision have no turn, but they were recorded.
    const cut: EvidenceGraph = structuredClone(graph);
    cut.nodes = cut.nodes.filter((n) => n.label !== 'Prompt');
    cut.rels = cut.rels.filter(
      (r) => r.to.label !== 'Prompt' && r.from.label !== 'Prompt',
    );
    cut.nodes.push(
      N('Session', 'h:other', { band: 'ambiguous', agent: 'a', score: 0.2, title: null }),
      N('Plan', 'P9', { t: t(4), approved: true, text: 'Other', session: 'h:other' }),
    );
    const parts = withGraph(cut, (g) => briefParts(g)).sections;
    const rows = parts.find((s) => s.title === 'background')!.rows;
    // No goal: the plans first, then the latest decision.
    expect(rows.map((r) => [r.ref, r.kind])).toEqual([
      [
        'P1',
        "plan (not approved as written) in the session (the prompt before it wasn't captured)",
      ],
      ['D1', "decision in the session (the prompt before it wasn't captured)"],
      ['P2', "plan (approved) in the session (the prompt before it wasn't captured)"],
    ]);
    const plan = parts
      .find((s) => s.title === 'process')!
      .rows.find((r) => r.kind === 'plan')!;
    // A plan with no turn opened its session: it is this PR's plan, never "none recorded".
    expect(plan.fact).toBe(
      'Plans, in order: P1 "Limit v1" not approved as written → P2 "Limit v2" approved.',
    );
    expect(plan.cites).toEqual(['P1', 'P2']);
    expect(
      parts
        .find((s) => s.title === 'doNotSay')!
        .rows.find((r) => r.kind === 'recorded requests')?.text,
    ).toBe(
      "Plans/decisions were recorded (P1, D1, P2): don't say none was recorded, or that an approval or review wasn't.",
    );
    // Before a captured prompt, a turnless plan still shows (a session started
    // to carry out a plan opens with it); one after the last productive turn doesn't.
    const tail: EvidenceGraph = structuredClone(graph);
    tail.nodes.push(
      N('Plan', 'P8', { t: t(0), approved: true, text: 'Old', session: 'h:s' }),
      N('Plan', 'P7', { t: t(50), approved: true, text: 'Later', session: 'h:s' }),
    );
    tail.rels.push(
      R('IN_SESSION', ['Plan', 'P8'], ['Session', 'h:s']),
      R('IN_SESSION', ['Plan', 'P7'], ['Session', 'h:s']),
    );
    const tailParts = withGraph(tail, (g) => briefParts(g)).sections;
    const tailRefs = tailParts
      .find((s) => s.title === 'background')!
      .rows.map((r) => r.ref);
    expect(tailRefs).toContain('P8');
    expect(tailRefs).not.toContain('P7');
  });

  test('background: a short "implement the plan" request brings the plan before it', () => {
    const impl: EvidenceGraph = structuredClone(graph);
    impl.nodes.find((n) => n.id === 'S3')!.props.text = 'Implement the plan.';
    impl.nodes = impl.nodes.filter((n) => n.id !== 'P2');
    impl.rels = impl.rels.filter((r) => r.from.id !== 'P2' && r.to.id !== 'P2');
    const parts = withGraph(impl, (g) => briefParts(g)).sections;
    const bg = parts.find((s) => s.title === 'background')!.rows;
    // The plan before S3 is P1, made in an earlier turn.
    const planRow = bg.find((r) => /refers to/.test(String(r.kind)));
    expect(planRow?.ref).toBe('P1');
  });

  test('limits: CI on the final head is open only after a push or a PR made', () => {
    const lim = (x: EvidenceGraph) =>
      withGraph(x, (g) => briefParts(g))
        .sections.find((s) => s.title === 'limits')!
        .rows.map((r) => String(r.limit));
    // Only a failed push (its own row says what's unknown): no CI row.
    expect(lim(graph).some((l) => /CI results/.test(l))).toBe(false);
    const pushed: EvidenceGraph = structuredClone(graph);
    const s = pushed.nodes.find((n) => n.label === 'Session')!;
    s.props.remoteCmds = ['git push', 'gh pr create', 'gh run rerun'];
    s.props.remoteKinds = ['publish', 'publish', 'ci'];
    s.props.remoteT = [t(6), t(7), t(8)];
    s.props.remoteFailed = ['ok', 'ok', 'failed'];
    expect(lim(pushed)).toContain(
      'The session pushed and opened a PR (`git push`, `gh pr create`); CI results for the final head are not in the session logs (afterwards it ran `gh run rerun`, which failed; its output shows no check results).',
    );
    // A push alone is worded as a push, never as a PR opened.
    const pushOnly: EvidenceGraph = structuredClone(graph);
    Object.assign(pushOnly.nodes.find((n) => n.label === 'Session')!.props, {
      remoteCmds: ['git push'],
      remoteKinds: ['publish'],
      remoteT: [t(6)],
      remoteFailed: ['ok'],
    });
    expect(lim(pushOnly)).toContain(
      'The session pushed (`git push`); CI results for the final head are not in the session logs.',
    );
    // Check results after the last push cover the final head: no row.
    const checked: EvidenceGraph = structuredClone(pushOnly);
    Object.assign(checked.nodes.find((n) => n.label === 'Session')!.props, {
      remoteCmds: ['git push', 'gh pr checks'],
      remoteKinds: ['publish', 'ci'],
      remoteT: [t(6), t(7)],
      remoteFailed: ['ok', 'ok'],
      remoteResults: ['', 'results'],
    });
    expect(lim(checked).some((l) => /CI results/.test(l))).toBe(false);
    // Results that name an earlier commit only: said exactly so.
    const earlier: EvidenceGraph = structuredClone(checked);
    earlier.nodes.push(
      N('Commit', 'fed987cba654', { subject: 'fix: follow-up', body: null, t: t(9) }),
    );
    Object.assign(earlier.nodes.find((n) => n.label === 'Session')!.props, {
      remoteCmds: ['git push', 'gh run list', 'git push'],
      remoteKinds: ['publish', 'ci', 'publish'],
      remoteT: [t(6), t(7), t(10)],
      remoteFailed: ['ok', 'ok', 'ok'],
      remoteResults: ['', 'results abc123def456', ''],
    });
    expect(lim(earlier)).toContain(
      'The session pushed (`git push`); the logs record CI results (`gh run list`) for an earlier commit of this PR (abc123def456), not for the final head (fed987cba654).',
    );
    // A push before the PR's first commit pushed earlier work.
    const early: EvidenceGraph = structuredClone(pushed);
    early.nodes.find((n) => n.label === 'Session')!.props.remoteT = [
      '2000-01-01T00:00:00.000Z',
      '2000-01-01T00:00:01.000Z',
      '2000-01-01T00:00:02.000Z',
    ];
    expect(lim(early).some((l) => /CI results/.test(l))).toBe(false);
    // A push that failed reached nothing.
    s.props.remoteCmds = ['git push'];
    s.props.remoteKinds = ['publish'];
    s.props.remoteT = [t(6)];
    s.props.remoteFailed = ['failed'];
    expect(lim(pushed).some((l) => /CI results/.test(l))).toBe(false);
    // No session matched: no row, whatever the commits.
    const none: EvidenceGraph = structuredClone(graph);
    for (const n of none.nodes) if (n.label === 'Session') n.props.band = 'ambiguous';
    expect(lim(none).some((l) => /CI results/.test(l))).toBe(false);
  });

  test('housekeeping: binary artifacts and checksum files get a row', () => {
    const bin: EvidenceGraph = structuredClone(graph);
    bin.nodes.push(
      N('File', 'release/SHA256SUMS', { role: 'config', inPr: true }),
      N('File', 'assets/logo.png', { role: 'config', inPr: true }),
    );
    const hk = withGraph(bin, (g) => briefParts(g))
      .sections.find((s) => s.title === 'housekeeping')!
      .rows.find((r) => /binary artifacts/.test(String(r.what)));
    expect(hk?.files).toEqual(['assets/logo.png', 'release/SHA256SUMS']);
  });

  test('requestText drops task boilerplate and keeps the reason when clipping', () => {
    const text = [
      'Fix the cache eviction order.',
      'Work in the worktree at /tmp/wt on branch fix-cache.',
      'bun test tests/cache.test.ts',
      'End commits with Co-Authored-By: Someone <x@example.com>',
      ...Array.from({ length: 40 }, (_, i) => `Detail number ${i} about the layout.`),
      'This matters because stale entries are served after a restart.',
    ].join('\n');
    const out = requestText(text, 600);
    expect(out.length).toBeLessThanOrEqual(600);
    expect(out).toStartWith('Fix the cache eviction order.');
    expect(out).not.toContain('worktree');
    expect(out).not.toContain('Co-Authored-By');
    expect(out).not.toContain('bun test');
    expect(out).toContain('because stale entries are served after a restart');
    expect(out).toContain('…');
    // Short requests are quoted whole.
    expect(requestText('Make it faster.')).toBe('Make it faster.');
  });

  test('addedFact picks the telling added line: an option, a default, a step', () => {
    expect(
      addedFact([
        {
          code: [
            '+ // helper',
            "+ import { x } from 'y';",
            '+ const total = sum(items);',
            "+ program.option('--dry-run', 'print only');",
          ],
        },
      ]),
    ).toBe("program.option('--dry-run', 'print only');");
    expect(addedFact([{ code: ['+       - name: Upload release assets'] }])).toBe(
      '- name: Upload release assets',
    );
    expect(addedFact([{ code: ['+ }'] }])).toBeUndefined();
  });

  test('planText quotes the why-sections of a plan before its steps', () => {
    const plan = [
      '# Rework the cache',
      '## Steps',
      ...Array.from({ length: 60 }, (_, i) => `- step ${i} edits a file`),
      '## Context',
      'Entries outlive a restart, so users see stale data.',
    ].join('\n');
    const out = planText(plan, 200);
    expect(out).toStartWith('# Rework the cache ## Context Entries outlive a restart');
    expect(out.length).toBeLessThanOrEqual(200);
  });

  test('process rows: session role, plan history, test trajectory, failed commands', () => {
    expect(sec('process').map((r) => [r.ref, r.kind, r.fact])).toEqual([
      [
        'PR1',
        'session',
        "Claude Code session, made commits (abc123def456); turns that produced this PR's edits or commits: S3.",
      ],
      [
        'PR2',
        'plan',
        'Plans, in order: P1 "Limit v1" not approved as written → P2 "Limit v2" approved.',
      ],
      [
        'PR3',
        'decision',
        '1 question(s) answered by the user: D1 (turn S3), record cut off.',
      ],
      [
        'PR4',
        'test',
        "`bun test` failed in the first run, then passed (failing to passing). 2 runs in this PR's turns, in order: failed (R1), then passed (R2); a passing run came after the last commit (R2).",
      ],
      [
        'PR5',
        // Kinds that never failed share one row.
        'checks',
        'No failures: typecheck (1 run(s), last R3 passed, passed after the last commit (R3)).',
      ],
      [
        'PR6',
        'commands',
        '2 failed non-check command(s) recorded in the Claude Code session, e.g. `git push`.',
      ],
    ]);
  });

  test('a receipt replaces log runs of its kind; the behavior line quotes conditions', () => {
    expect(sec('validation').map((r) => r.check)).toEqual(['V1', 'R2']);
    expect(sec('changes')[0]!.behavior).toEqual([
      'a.ts: if (n >= 10) → if (n >= 12)',
      'a.ts: + if (!cmd) return;',
      'a.ts: - if (legacy)',
    ]);
    expect(sec('commitMessages')).toEqual([]);
    expect(b.branchy).toEqual(['src/a.ts']);
  });

  test('render flags universal words about branching code without instruction rows', () => {
    const r = applyBrief('The `src/a.ts` guard always returns early. [CH1]', b);
    expect(r.flags.map((f) => f.severity)).toEqual(['check']);
  });
});

test('condition facts: changed conditions, added branches and fallbacks, removed conditions', () => {
  expect(
    conditionFacts(
      ['  if (n >= 10) return;', '  if (legacy) x();', '  if (a) run(1);'],
      [
        '  if (n >= 12) return;',
        '  const k = opts.limit ?? 20;',
        '  if (a) run(1, 2);',
        '  } catch {',
        '    return undefined;',
        '  const s = `${ok ? "yes" : "no"}`;',
      ],
    ),
  ).toEqual([
    'if (n >= 10) return; → if (n >= 12) return;',
    '+ const k = opts.limit ?? 20;',
    '+ } catch { return undefined;',
    '- if (legacy) x();',
  ]);
  // Comparison values `pairs` already show aren't repeated; prose files have none.
  expect(
    conditionFacts(
      ['if (n >= 10) {'],
      ['if (n >= 12) {'],
      ['if (n >= 10) { → if (n >= 12) {'],
    ),
  ).toEqual([]);
  const [md] = patchHunks(
    [
      'diff --git a/a.md b/a.md',
      '--- a/a.md',
      '+++ b/a.md',
      '@@ -1 +1 @@',
      '-x',
      '+if (the user asks) say so',
      '',
    ].join('\n'),
  );
  expect(md!.conds).toEqual([]);
  expect(
    behaviorOf([
      { file: 'src/x.ts', diff: 'diff:9', conds: ['- if (a)', '+ if (b)'] },
      {
        file: 'src/y.ts',
        diff: 'diff:3',
        conds: ['+ const n = o.n ?? 5;', 'if (c) → if (d)'],
      },
    ]),
  ).toEqual([
    'y.ts: if (c) → if (d)',
    'y.ts: + const n = o.n ?? 5;',
    'x.ts: + if (b)',
    'x.ts: - if (a)',
  ]);
});

test('a commit sentence naming one of its files is placed there; weak or test-only matches nowhere', () => {
  const hunks = [
    { file: 'src/util/shell.ts', symbols: ['splitCommands'], words: ['quote', 'split'] },
    { file: 'src/digest/build.ts', symbols: ['commandKey'], words: ['key', 'group'] },
    { file: 'tests/shell.test.ts', symbols: [], words: ['heredoc', 'splitter', 'quote'] },
  ];
  expect(
    describedHunks(
      hunks,
      'A new splitter (src/util/shell.ts) feeds detection, grouping and commits.',
    ),
  ).toEqual(['src/util/shell.ts']);
  // Two shared words out of many is a weak match.
  expect(
    describedHunks(
      hunks,
      'Quote and split handling changed for heredoc bodies in long pasted scripts.',
    ),
  ).toEqual([]);
  // Only the test file matches, and the sentence isn't about tests.
  expect(describedHunks(hunks, 'Heredoc splitter quote handling.')).toEqual([]);
});
