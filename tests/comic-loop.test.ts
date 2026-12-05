import { describe, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  archiveCandidate,
  comicLoopCmd,
  comicLoopImportCmd,
  loadLoop,
  noteRender,
  restoreCandidate,
} from '../src/commands/comicLoop.ts';
import { BLIND_DIMENSIONS, GATES } from '../src/comic/judging.ts';
import { svgToPng } from '../src/comic/raster.ts';
import { artFingerprint } from '../src/comic/composition.ts';
import type { ComicScript } from '../src/comic/types.ts';

const script = {
  v: 2,
  title: 'T',
  panels: [{ scene: 's', dialogue: [{ speaker: 'Cat', text: 'SECRET PUNCHLINE' }] }],
  anchor: { change: 'secret change', terms: ['x'] },
} as unknown as ComicScript;

async function runDir(color = '#f00') {
  const dir = mkdtempSync(join(tmpdir(), 'loop-'));
  mkdirSync(join(dir, 'out'), { recursive: true });
  const png = await svgToPng(
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="${color}"/></svg>`,
  );
  writeFileSync(join(dir, 'out', 'comic.png'), png);
  writeFileSync(join(dir, 'title.txt'), 'PR title');
  writeFileSync(join(dir, 'body.md'), 'PR body');
  return { id: '20261116-000000', dir };
}
const quiet = { json: true } as const;

/** The misread review comes first: answer it clear so the cold read follows. */
async function clearMisread(run: Awaited<ReturnType<typeof runDir>>, id = 'c1') {
  await comicLoopCmd(run, quiet);
  writeFileSync(join(run.dir, 'judge', `misread-${id}`, 'result.json'), JSON.stringify({ state: 'clear', items: [] }));
  comicLoopImportCmd(run, { task: `misread:${id}`, agentId: `m-${id}`, ...quiet });
}

describe('comic loop', () => {
  test('archives each distinct render once, before it can be replaced', async () => {
    const run = await runDir();
    expect(archiveCandidate(run, script, true)).toBe('c1');
    expect(archiveCandidate(run, script, true)).toBe('c1');
    expect(existsSync(join(run.dir, 'candidates', 'c1', 'comic.png'))).toBe(true);
    expect(existsSync(join(run.dir, 'candidates', 'c1', 'comic.json'))).toBe(true);
    writeFileSync(
      join(run.dir, 'out', 'comic.png'),
      await svgToPng(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#00f"/></svg>',
      ),
    );
    expect(archiveCandidate(run, script, true)).toBe('c2');
    expect(loadLoop(run)!.candidates.map((c) => c.parent)).toEqual([null, 'c1']);
  });

  test('the cold-read packet holds only the image, never the script or PR', async () => {
    const run = await runDir();
    archiveCandidate(run, script, true);
    await clearMisread(run);
    await comicLoopCmd(run, quiet);
    const dir = join(run.dir, 'judge', 'observe-c1');
    const text = readFileSync(join(dir, 'instructions.md'), 'utf8');
    expect(text).not.toContain('SECRET PUNCHLINE');
    expect(text).not.toContain('secret change');
    expect(text).not.toContain('PR body');
    expect(existsSync(join(dir, 'A-1000.png'))).toBe(true);
    expect(existsSync(join(dir, 'A-360.png'))).toBe(false);
  });

  test('imports answers, counts every judge call and needs a real agent id', async () => {
    const run = await runDir();
    archiveCandidate(run, script, true);
    await clearMisread(run);
    await comicLoopCmd(run, quiet);
    const result = join(run.dir, 'judge', 'observe-c1', 'result.json');
    writeFileSync(result, JSON.stringify({ panels: [] }));
    expect(() => comicLoopImportCmd(run, { task: 'observe:c1', ...quiet })).toThrow(
      /agent-id/,
    );
    expect(() =>
      comicLoopImportCmd(run, { task: 'observe:c1', agentId: 'a1', ...quiet }),
    ).toThrow(/needs fixing/);
    expect(loadLoop(run)!.used.judgeCalls).toBe(2);
    writeFileSync(
      result,
      JSON.stringify({
        panels: ['a red square'],
        text: [],
        apparentChange: 'unclear',
        mechanism: {
          state: 'none-identifiable',
          visibleSituation: 'red',
          devices: [],
          essentialClues: [],
          interpretation: 'none',
        },
        scores: Object.fromEntries(
          BLIND_DIMENSIONS.map((d) => [d, { state: 'assessed', score: 4, reason: 'r' }]),
        ),
      }),
    );
    comicLoopImportCmd(run, { task: 'observe:c1', agentId: 'a2', ...quiet });
    await comicLoopCmd(run, quiet);
    // No phone-width reader: after the cold read comes the fact check.
    expect(existsSync(join(run.dir, 'judge', 'phone-c1'))).toBe(false);
    const check = readFileSync(
      join(run.dir, 'judge', 'check-c1', 'instructions.md'),
      'utf8',
    );
    expect(check).toContain('SECRET PUNCHLINE'); // the checker does get the facts
    writeFileSync(
      join(run.dir, 'judge', 'check-c1', 'result.json'),
      JSON.stringify({
        gates: Object.fromEntries(GATES.map((g) => [g, { state: 'pass', reason: 'r' }])),
        prMeaning: { state: 'assessed', score: 4, reason: 'r' },
        issues: [],
      }),
    );
    comicLoopImportCmd(run, { task: 'check:c1', agentId: 'a3', ...quiet });
    await comicLoopCmd(run, quiet);
    const s = loadLoop(run)!;
    expect(s.incumbent).toBe('c1');
    expect(s.used.judgeCalls).toBe(4);
  });

  test('a check answer with prMeaning and issues nested in gates is lifted, then validated', async () => {
    const run = await runDir();
    archiveCandidate(run, script, true);
    await clearMisread(run);
    await comicLoopCmd(run, quiet);
    writeFileSync(
      join(run.dir, 'judge', 'observe-c1', 'result.json'),
      JSON.stringify({
        panels: ['a red square'],
        text: [],
        apparentChange: 'unclear',
        mechanism: {
          state: 'none-identifiable',
          visibleSituation: 'red',
          devices: [],
          essentialClues: [],
          interpretation: 'none',
        },
        scores: Object.fromEntries(
          BLIND_DIMENSIONS.map((d) => [d, { state: 'assessed', score: 4, reason: 'r' }]),
        ),
      }),
    );
    comicLoopImportCmd(run, { task: 'observe:c1', agentId: 'a1', ...quiet });
    await comicLoopCmd(run, quiet);
    const result = join(run.dir, 'judge', 'check-c1', 'result.json');
    const nested = (gate: string) =>
      JSON.stringify({
        gates: {
          ...Object.fromEntries(GATES.map((g) => [g, { state: 'pass', reason: 'r' }])),
          factualIntegrity: { state: gate, reason: 'r' },
          prMeaning: { state: 'assessed', score: 4, reason: 'r' },
          issues: [],
        },
      });
    // Lifting never hides a bad gate: validation still names it.
    writeFileSync(result, nested('maybe'));
    expect(() => comicLoopImportCmd(run, { task: 'check:c1', agentId: 'a2', ...quiet })).toThrow(
      /gates\.factualIntegrity\.state/,
    );
    // A failing gate imports as a failing gate (here also one brace short, as real checkers sent).
    writeFileSync(result, nested('fail').slice(0, -1));
    comicLoopImportCmd(run, { task: 'check:c1', agentId: 'a3', ...quiet });
    let c = loadLoop(run)!.candidates.find((x) => x.id === 'c1')!;
    expect(c.check!.gates.factualIntegrity.state).toBe('fail');
    expect(Object.keys(c.check!.gates)).toEqual([...GATES]);
    expect(c.check!.prMeaning).toMatchObject({ score: 4 });
    expect(c.check!.issues).toEqual([]);
    // A balanced nested answer that passes is lifted and kept.
    writeFileSync(result, nested('pass'));
    comicLoopImportCmd(run, { task: 'check:c1', agentId: 'a4', ...quiet });
    c = loadLoop(run)!.candidates.find((x) => x.id === 'c1')!;
    expect(c.check!.gates.factualIntegrity.state).toBe('pass');
    expect(Object.keys(c.check!).sort()).toEqual(['gates', 'issues', 'prMeaning']);
  });

  test('render counting starts the budget', async () => {
    const run = await runDir();
    noteRender(run);
    noteRender(run);
    expect(loadLoop(run)!.used.renders).toBe(2);
  });
});

describe('restoring a candidate', () => {
  const second = { ...script, title: 'Other' } as unknown as ComicScript;
  /** Draw a candidate: an image, art and manifests that carry its script's fingerprint. */
  async function draw(run: Awaited<ReturnType<typeof runDir>>, s: ComicScript, color: string) {
    writeFileSync(
      join(run.dir, 'out', 'comic.png'),
      await svgToPng(
        `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="${color}"/></svg>`,
      ),
    );
    mkdirSync(join(run.dir, 'art'), { recursive: true });
    writeFileSync(join(run.dir, 'art', 'page.png'), `page-${color}`);
    const manifest = JSON.stringify({ lettering: 'model', fingerprint: artFingerprint(s, 'model') });
    writeFileSync(join(run.dir, 'out', 'manifest.json'), manifest);
    writeFileSync(join(run.dir, 'art', 'manifest.json'), manifest);
    writeFileSync(join(run.dir, 'comic.json'), JSON.stringify(s));
    return archiveCandidate(run, s, true)!;
  }

  test('an earlier candidate that wins brings its own manifests and art back', async () => {
    const run = await runDir();
    const c1 = await draw(run, script, '#f00');
    const c2 = await draw(run, second, '#00f');
    expect([c1, c2]).toEqual(['c1', 'c2']);
    // The later candidate is on disk; the judges keep the first.
    restoreCandidate(run, 'c1');
    const fp = artFingerprint(script, 'model');
    for (const f of ['out/manifest.json', 'art/manifest.json'])
      expect(JSON.parse(readFileSync(join(run.dir, f), 'utf8')).fingerprint).toBe(fp);
    expect(readFileSync(join(run.dir, 'art', 'page.png'), 'utf8')).toBe('page-#f00');
    expect(JSON.parse(readFileSync(join(run.dir, 'comic.json'), 'utf8')).title).toBe('T');
  });

  test('a candidate archived without manifests gets its fingerprint recomputed', async () => {
    const run = await runDir();
    await draw(run, script, '#f00');
    await draw(run, second, '#00f');
    for (const f of ['out-manifest.json', 'art-manifest.json'])
      rmSync(join(run.dir, 'candidates', 'c1', f), { force: true });
    restoreCandidate(run, 'c1');
    const fp = artFingerprint(script, 'model');
    for (const f of ['out/manifest.json', 'art/manifest.json'])
      expect(JSON.parse(readFileSync(join(run.dir, f), 'utf8')).fingerprint).toBe(fp);
  });
});

describe('repair base', () => {
  test('a repair edits the baseline, not a rejected newer candidate', async () => {
    const { repairReference } = await import('../src/commands/comicLoop.ts');
    const run = await runDir();
    archiveCandidate(run, script, true);
    writeFileSync(
      join(run.dir, 'out', 'comic.png'),
      await svgToPng(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#0f0"/></svg>',
      ),
    );
    archiveCandidate(run, script, true);
    for (const id of ['c1', 'c2'])
      writeFileSync(join(run.dir, 'candidates', id, 'page.png'), id);
    const s = loadLoop(run)!;
    s.log.push(
      { candidate: 'c1', decision: 'baseline', reason: '' },
      { candidate: 'c2', decision: 'rejected', reason: '' },
    );
    writeFileSync(join(run.dir, 'comic-loop.json'), JSON.stringify(s));
    expect(repairReference(run)!.path).toContain(join('candidates', 'c1'));
  });
});
