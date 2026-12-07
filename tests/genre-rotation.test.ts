import { describe, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { genreList, loadConfig } from '../src/config.ts';
import { parseGenreFile, withPackage } from '../src/comic/genre/load.ts';
import type { Genre } from '../src/comic/genre/types.ts';
import { freshGenres, genreById, genreKey, genreOptions, GENRES, inRotation, rotationGenres } from '../src/comic/genres.ts';
import { genreRotationReport } from '../src/commands/doctor.ts';
import { tempDir } from './helpers.ts';

const stub = (id: string, extra: Partial<Genre> = {}): Genre => ({ id, name: id, setting: 'somewhere', archetypes: ['a hero'], props: ['a sign'], jokeHooks: [], styles: [], ...extra });

/** Assigns `n` comics in a row, each seeing the ones before it as history (newest first). */
function simulate(n: number, opts: { catalog?: Genre[]; allowed?: string[]; start?: string[]; seed?: (i: number) => string } = {}): string[] {
  const used = [...(opts.start ?? [])];
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const [pick] = genreOptions([], {
      catalog: opts.catalog ?? GENRES,
      history: used.map((genre) => ({ genre })),
      seed: opts.seed?.(i) ?? `repo branch-${i}`,
      ...(opts.allowed ? { allowed: opts.allowed } : {}),
    });
    out.push(pick!.id);
    used.unshift(pick!.id);
  }
  return out;
}

describe('genres take turns', () => {
  test('only ready genres take turns; every built-in declares its status', () => {
    for (const g of GENRES) expect(['ready', 'backlog']).toContain(g.status ?? 'none');
    const ready = GENRES.filter((g) => g.status === 'ready').map((g) => g.id).sort();
    expect(rotationGenres().map((g) => g.id).sort()).toEqual(ready);
    expect(ready).toContain('space-opera');
    expect(ready).toContain('anime-fantasy');
  });

  test('a strict round-robin: each ready genre once per cycle, whatever the seeds', () => {
    // Every ready genre of equal weight comes round once per cycle; lighter genres skip turns by design.
    const equal = rotationGenres().filter((g) => (g.weight ?? 1) === 1);
    const ready = equal.length;
    const picks = simulate(ready * 20, { catalog: equal });
    for (let c = 0; c < 20; c++) expect(new Set(picks.slice(c * ready, (c + 1) * ready)).size).toBe(ready);
    const three = [stub('a'), stub('b'), stub('c')];
    const p3 = simulate(60, { catalog: three });
    for (let i = 3; i < p3.length; i++) expect(p3[i]).toBe(p3[i - 3]);
    expect(new Set(p3.slice(0, 3)).size).toBe(3);
  });

  test('a newly added genre goes next, then joins the cycle', () => {
    const before = [stub('a'), stub('b')];
    const history = simulate(6, { catalog: before });
    const after = simulate(6, { catalog: [...before, stub('c')], start: [...history].reverse() });
    expect(after[0]).toBe('c');
    for (let i = 3; i < after.length; i++) expect(after[i]).toBe(after[i - 3]);
  });

  test('backlog genres never take turns, but can be pinned or listed', () => {
    // A backlog genre of its own, so this holds however many built-in genres are ready.
    const catalog = [...GENRES, stub('old-backlog', { status: 'backlog' })];
    const picks = simulate(200, { catalog, seed: (i) => `seed ${i}` });
    const backlog = catalog.filter((g) => !inRotation(g)).map((g) => g.id);
    expect(backlog).toContain('old-backlog');
    expect(picks.some((p) => backlog.includes(p))).toBe(false);
    expect(genreOptions([], { pinned: 'old-backlog', catalog })[0]!.id).toBe('old-backlog');
    expect(new Set(simulate(4, { catalog, allowed: ['old-backlog', 'space-opera'] }))).toEqual(new Set(['old-backlog', 'space-opera']));
  });

  test('config genres narrows the turns; a list naming nothing here falls back to the rotation', () => {
    expect(simulate(5, { allowed: ['space-opera'] })).toEqual(Array(5).fill('space-opera'));
    expect(rotationGenres(GENRES, ['no-such-genre']).map((g) => g.id).sort()).toEqual(rotationGenres().map((g) => g.id).sort());
    expect(genreList('Space-Opera, anime-fantasy,,space-opera')).toEqual(['space-opera', 'anime-fantasy']);
    expect(genreList(['auto'])).toEqual([]);
    expect(genreList('auto')).toEqual([]);
  });

  test('a refreshed PR keeps its genre while it still takes turns', () => {
    // Over the three shipped genres, every one but space opera was used recently, so space opera is next.
    const catalog = GENRES.filter((g) => ['space-opera', 'anime-fantasy', 'anime-scifi'].includes(g.id));
    const history = [{ genre: 'anime-fantasy' }, { genre: 'anime-scifi' }];
    expect(genreOptions([], { history, catalog })[0]!.id).toBe('space-opera');
    expect(genreOptions([], { history, catalog, keep: 'anime-fantasy' })[0]!.id).toBe('anime-fantasy');
    // A kept genre that left the rotation gives way to the next turn.
    expect(genreOptions([], { history, catalog, keep: 'pirates' })[0]!.id).toBe('space-opera');
    expect(genreOptions([], { history, catalog, keep: 'anime-fantasy', allowed: ['space-opera'] })[0]!.id).toBe('space-opera');
  });

  test('with no history, the first pick spreads evenly across seeds', () => {
    const catalog = [stub('a'), stub('b'), stub('c')];
    const counts: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 600; i++) counts[freshGenres([], `repo ${i}`, catalog)[0]!.id]!++;
    for (const n of Object.values(counts)) expect(n).toBeGreaterThan(150);
  });

  test('weights: a genre of weight 0.5 comes round about half as often, and order stays round-robin for equal weights', () => {
    // Turns are whole comics, so the share is close to half once several genres take turns.
    const catalog = [stub('a'), stub('b'), stub('d'), stub('e'), stub('f'), stub('c', { weight: 0.5 })];
    const picks = simulate(600, { catalog });
    const n = (id: string) => picks.filter((p) => p === id).length;
    expect(Math.abs(n('a') - n('b'))).toBeLessThanOrEqual(2);
    expect(n('c') / n('a')).toBeGreaterThan(0.45);
    expect(n('c') / n('a')).toBeLessThan(0.62);
    // Never-used genres still come first, the heavier ones before the lighter.
    expect(freshGenres([], 's', catalog).slice(-1)[0]!.id).toBe('c');
    expect(GENRES.filter((g) => g.weight === 0.5).map((g) => g.id).sort()).toEqual(['pirates', 'post-apocalyptic', 'wild-west']);
  });

  test('a replaced id counts as the genre that replaced it', () => {
    const catalog = [stub('anime-x', { replaces: ['old-mecha'] }), stub('b')];
    expect(genreById('old-mecha', catalog)?.id).toBe('anime-x');
    expect(genreKey('Old-Mecha', catalog)).toBe('anime-x');
    expect(freshGenres(['old-mecha'], 's', catalog).map((g) => g.id)).toEqual(['b', 'anime-x']);
  });
});

describe('genre status in the manifest', () => {
  const manifest = (extra: string) => `---\nid: bakery\nname: Bakery\nsetting: a cozy bakery\narchetypes:\n  - baker\nprops:\n  - chalkboard\n${extra}---\n`;

  test('status is ready or backlog', () => {
    expect(parseGenreFile(manifest('status: backlog\n')).genre?.status).toBe('backlog');
    expect(parseGenreFile(manifest('status: done\n')).problems.map((p) => p.where)).toContain('status');
    expect(parseGenreFile(manifest('')).genre?.status).toBeUndefined();
  });

  test('ready needs an archetype guide and an enforced style', () => {
    const noPackage = parseGenreFile(manifest('status: ready\n'));
    expect(noPackage.genre).toBeUndefined();
    expect(noPackage.problems.find((p) => p.where === 'status')?.problem).toContain('archetypes.json');
    const af = GENRES.find((g) => g.id === 'anime-fantasy')!;
    const noStyle = withPackage({ ...stub('x', { status: 'ready' }) }, { archetypes: af.package!.archetypes! });
    expect(noStyle.problems.find((p) => p.where === 'status')?.problem).toContain('enforced style');
    expect(withPackage({ ...stub('x', { status: 'ready', styleMix: { webcomic: 1 } }) }, { archetypes: af.package!.archetypes! }).genre).toBeDefined();
  });

  test('extending a genre keeps its assigned style', () => {
    const g = parseGenreFile(manifest('extends: anime-fantasy\n')).genre!;
    expect(g.styleMix).toEqual({ 'anime-fantasy': 1 });
    expect(genreOptions([], { pinned: 'bakery', catalog: [...GENRES, g], seed: 's' })[0]!.assignedStyle).toBe('anime-fantasy');
    const own = parseGenreFile(manifest('extends: anime-fantasy\nstyleMix:\n  - webcomic 1\n')).genre!;
    expect(own.styleMix).toEqual({ webcomic: 1 });
  });

  test('weight is a number above 0 and at most 10', () => {
    expect(parseGenreFile(manifest('weight: 0.5\n')).genre?.weight).toBe(0.5);
    expect(parseGenreFile(manifest('weight: 1\n')).genre?.weight).toBeUndefined();
    for (const bad of ['0', '11', 'often']) expect(parseGenreFile(manifest(`weight: ${bad}\n`)).problems.map((p) => p.where)).toContain('weight');
  });

  test('merged genres resolve to the genre that absorbed them', () => {
    for (const [old, now] of [['heist', 'caper'], ['spy-thriller', 'caper'], ['dungeon-crawl', 'fantasy-quest'], ['kaiju', 'anime-scifi'], ['mission-control', 'space-opera'], ['everyday', 'developer-humor'], ['mecha', 'anime-scifi']])
      expect([old, genreById(old)?.id]).toEqual([old, now]);
    for (const dropped of ['time-travel', 'haunted-house']) expect(genreById(dropped)).toBeUndefined();
  });

  test('replaces lists other genre ids', () => {
    expect(parseGenreFile(manifest('replaces:\n  - Mecha\n')).genre?.replaces).toEqual(['mecha']);
    expect(parseGenreFile(manifest('replaces:\n  - bakery\n')).problems.map((p) => p.where)).toContain('replaces[0]');
  });
});

describe('the anime fantasy look is enforced', () => {
  test('every anime fantasy comic is assigned its house style', () => {
    for (let i = 0; i < 10; i++)
      expect(genreOptions([], { pinned: 'anime-fantasy', seed: `s${i}` })[0]!.assignedStyle).toBe('anime-fantasy');
  });
});

describe('doctor notes on the rotation settings', () => {
  test('a pinned or listed backlog genre is noted; unknown listed ids are reported', () => {
    const dir = tempDir('tracetoon-rotation-');
    const config = join(dir, 'config.json');
    const prev = process.env.TRACETOON_CONFIG;
    process.env.TRACETOON_CONFIG = config;
    try {
      mkdirSync(dir, { recursive: true });
      // Two backlog genres of the test's own (user genres), so this holds however many built-ins are ready.
      for (const id of ['old-pirates', 'old-caper']) {
        mkdirSync(join(dir, 'genres', id), { recursive: true });
        writeFileSync(join(dir, 'genres', id, 'genre.md'), `---\nid: ${id}\nname: ${id}\nstatus: backlog\nsetting: somewhere\narchetypes:\n  - a hero\nprops:\n  - a sign\n---\n`);
      }
      writeFileSync(config, JSON.stringify({ genre: 'old-pirates', genres: ['space-opera', 'old-caper', 'nope'] }));
      expect(loadConfig().genres).toEqual(['space-opera', 'old-caper', 'nope']);
      expect(genreRotationReport()).toEqual({ backlog: ['old-pirates', 'old-caper'], unknown: ['nope'] });
      writeFileSync(config, JSON.stringify({ genres: 'space-opera,anime-fantasy' }));
      expect(genreRotationReport()).toEqual({ backlog: [], unknown: [] });
    } finally {
      if (prev === undefined) delete process.env.TRACETOON_CONFIG;
      else process.env.TRACETOON_CONFIG = prev;
    }
  });
});
