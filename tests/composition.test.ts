import { afterEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  artFingerprint,
  artMatches,
  comicSummary,
  frameAspect,
  resolveComposition,
  visibleHeadline,
} from '../src/comic/composition.ts';
import { composePage, imageSize } from '../src/comic/compose.ts';
import { checkScript, errors, pageText, transcript } from '../src/comic/script.ts';
import { artPrompt, pagePrompt } from '../src/comic/providers.ts';
import { svgToPng } from '../src/comic/raster.ts';
import { recentComics, recentStyles } from '../src/github/history.ts';
import { encodeMeta } from '../src/github/body.ts';
import { prTruth } from '../src/git/pr.ts';
import type { ComicScript } from '../src/comic/types.ts';
import { anchoredStory, COMIC_STORIES } from './fixtures/comic-stories.ts';
import { pageScript } from './pageScript.ts';
import { freshGenres, genreOptions, GENRES } from '../src/comic/genres.ts';
import { styleById } from '../src/comic/styles.ts';
import { makeRepo, tempDir } from './helpers.ts';

setDefaultTimeout(90_000);
const CLI = process.env.TRACETOON_TEST_CLI ?? resolve(import.meta.dir, '../src/cli.ts');
const example = (id: string): ComicScript => anchoredStory(id);
/** Whether any art was drawn in a run folder. */
const r_existsArt = (run: string) => existsSync(join(run, 'art', 'page.png')) || existsSync(join(run, 'out', 'comic.png'));

describe('story-led compositions', () => {
  test('a hidden art title is absent everywhere readers see lettering, while metadata stays named', () => {
    const s = example('single');
    s.headline = 'This metadata headline has more than six words';
    expect(errors(checkScript(s))).toEqual([]);
    expect(visibleHeadline(s)).toBe('');
    expect(pageText(s)).toEqual(['One tiny handle.', 'open handle']);
    expect(pagePrompt(s)).not.toContain(s.headline);
    expect(pagePrompt(s)).not.toContain('lettered big and bold');
    expect(pagePrompt(s)).toContain('No visible title');
    expect(transcript(s)).not.toContain(s.headline);
    expect(composePage(s, [])).not.toContain(s.headline);
    expect(s.title).toBe('The Last Drip');
  });

  test('explicit composition wins over the stock horizontal-strip and headline instructions', () => {
    const s = example('vertical');
    s.format = 'strip';
    const prompt = pagePrompt(s);
    expect(prompt).toContain('portrait 3:4');
    expect(prompt).toContain('Composition: vertical');
    expect(prompt).not.toContain('horizontal row');
    expect(prompt).not.toMatch(/bold brush-script headline|Headline, lettered/);
    expect(prompt).toContain('original fictional characters only');
    expect(artPrompt(s.panels[0]!, 0, s)).not.toContain('Square image');
    expect(frameAspect(s, 0)).toBe('16:9');
  });

  test('geometry validates bounds, reading-order count, safe clipping and deliberate insets', () => {
    const s = example('comparison');
    s.composition!.frames = [{ x: 0, y: 0, w: 1, h: 1 }];
    expect(errors(checkScript(s)).some((p) => p.where === 'composition.frames')).toBe(
      true,
    );
    s.composition!.frames = [
      { x: 0, y: 0, w: 0.6, h: 1 },
      { x: 0.5, y: 0, w: 0.6, h: 1 },
    ];
    expect(errors(checkScript(s)).some((p) => p.problem.includes('bounds'))).toBe(true);
    s.composition!.frames[1]!.w = 0.5;
    expect(errors(checkScript(s)).some((p) => p.problem.includes('overlaps'))).toBe(true);
    const inset = example('hero-inset');
    expect(errors(checkScript(inset))).toEqual([]);
    inset.composition!.family = 'custom';
    inset.composition!.frames = resolveComposition(example('hero-inset'))!.frames;
    expect(errors(checkScript(inset)).some((p) => p.problem.includes('overlaps'))).toBe(
      true,
    );
    inset.composition!.frames.slice(1).forEach((f) => (f.inset = true));
    expect(errors(checkScript(inset))).toEqual([]);
    const diagonal = example('diagonal');
    diagonal.composition!.frames = resolveComposition(diagonal)!.frames;
    diagonal.composition!.frames[0]!.textBox = { x: 0.7, y: 0.7, w: 0.2, h: 0.2 };
    expect(
      errors(checkScript(diagonal)).some((p) =>
        p.problem.includes('inside the clipping polygon'),
      ),
    ).toBe(true);
    diagonal.composition!.frames[0]!.clip = [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
    ];
    expect(
      errors(checkScript(diagonal)).some((p) => p.problem.includes('convex polygon')),
    ).toBe(true);
  });

  test('overlay preserves six different geometries and rasterizes without square-grid fallback', async () => {
    for (const item of COMIC_STORIES) {
      const script = anchoredStory(item.id);
      expect(errors(checkScript(script))).toEqual([]);
      const svg = composePage(script, []);
      expect(svg.match(/<clipPath/g)).toHaveLength(script.panels.length);
      expect(svg).not.toContain('transform="scale(');
      expect(svg).toContain('made with Tracetoon');
      const size = imageSize(await svgToPng(svg, 800))!;
      expect(size.w).toBe(800);
      if (item.id === 'vertical' || item.id === 'asymmetric')
        expect(size.h).toBeGreaterThan(size.w);
      if (item.id === 'diagonal')
        // Panel shapes only: the footer's Tracetoon icon is drawn with polygons too.
        expect(
          svg.replace(/<svg x=[\s\S]*?<\/svg>/g, '').match(/<polygon/g),
        ).toHaveLength(4);
    }
    const final = resolveComposition(example('asymmetric'))!.frames;
    expect(final.at(-1)!.h).toBeGreaterThan(final[0]!.h);
  });

  test('overlay refuses clipped or overflowing dialogue instead of stretching it', () => {
    const s = example('comparison');
    s.composition!.frames = [
      { x: 0, y: 0, w: 0.06, h: 1 },
      { x: 0.1, y: 0, w: 0.9, h: 1 },
    ];
    expect(() => composePage(s, [])).toThrow('too narrow');
    const normal = example('comparison');
    expect(() =>
      composePage(normal, [], { panels: [[{ x: 0.95, y: 0.95 }], []] }),
    ).toThrow('does not fit');
    normal.panels[0]!.dialogue[0]!.text = 'Unbreakable'.repeat(30);
    expect(() => composePage(normal, [])).toThrow('does not fit');
  });

  test('cache fingerprints cover composition and title changes, not private reasoning', () => {
    const s = example('comparison');
    const original = artFingerprint(s, 'model');
    s.designReason = 'A private evaluation note.';
    expect(artFingerprint(s, 'model')).toBe(original);
    s.composition!.title.mode = 'none';
    expect(artFingerprint(s, 'model')).not.toBe(original);
    expect(artFingerprint(s, 'overlay')).not.toBe(artFingerprint(s, 'model'));
  });

  test('text written about the finished art can be corrected without a redraw', () => {
    const s = example('comparison');
    const original = artFingerprint(s, 'model');
    s.altText = 'A corrected description of what was actually drawn.';
    s.synopsis = 'A corrected one-line story.';
    s.panels[0]!.drawn = 'She is seated, holding the stamp up.';
    expect(artFingerprint(s, 'model')).toBe(original);
    // The transcript follows what was drawn.
    expect(transcript(s)).toContain('1. She is seated, holding the stamp up.');
    expect(errors(checkScript(s))).toEqual([]);
    // What the image model draws from still counts.
    s.panels[0]!.scene = `${s.panels[0]!.scene} At night.`;
    expect(artFingerprint(s, 'model')).not.toBe(original);
  });

  test('art drawn by an earlier build still matches until its text changes', () => {
    const s = example('comparison');
    // Earlier builds hashed everything but the private reasoning and anchor.
    const { designReason: _d, anchor: _a, ...art } = s;
    const legacy = createHash('sha256')
      .update(JSON.stringify({ art, lettering: 'model' }))
      .digest('hex');
    expect(legacy).not.toBe(artFingerprint(s, 'model'));
    expect(artMatches(legacy, s, 'model')).toBe(true);
    expect(artMatches(artFingerprint(s, 'model'), s, 'model')).toBe(true);
    expect(artMatches(legacy, s, 'overlay')).toBe(false);
    expect(artMatches(undefined, s, 'model')).toBe(false);
    s.altText = 'Edited before the art was adopted.';
    expect(artMatches(legacy, s, 'model')).toBe(false);
  });

  test('repeat checks are semantic, advisory and respect style pins and unknown history', () => {
    const s = example('diagonal');
    // Same story shape and cast, different genre: advisory warnings only.
    const recent = Array.from({ length: 3 }, () => ({
      ...comicSummary(s),
      genre: 'pirates',
      castNames: ['someone else'],
    }));
    const findings = checkScript(s, { recentComics: recent });
    expect(findings.filter((p) => p.severity === 'warning').map((p) => p.where)).toEqual([
      'composition',
      'characters',
    ]);
    expect(errors(findings)).toEqual([]);
    // Reusing a style or art family is fine; only the story shape is checked.
    expect(findings.some((p) => p.where === 'styleFamily' || p.where === 'style')).toBe(
      false,
    );
    const pair = example('comparison');
    const pairs = checkScript(pair, {
      recentComics: [{ ...comicSummary(pair), genre: 'pirates' }],
    });
    expect(
      pairs.some((p) => p.where === 'composition' && p.problem.includes('two-panel')),
    ).toBe(true);
    expect(
      checkScript(pair, { recentComics: [comicSummary(example('asymmetric'))] }).some(
        (p) => p.problem.includes('two-panel'),
      ),
    ).toBe(false);
    expect(
      checkScript(s, { recentComics: [{ style: 'some old custom style' }] }),
    ).toEqual([]);
    // A name an earlier comic used is advisory, whatever its case.
    const named = comicSummary(s).castNames!;
    expect(named.length).toBeGreaterThan(0);
    expect(named.every((n) => n === n.toLowerCase())).toBe(true);
    const reused = checkScript(s, {
      recentComics: [{ genre: 'pirates', castNames: [named[0]!] }],
    });
    expect(reused.filter((p) => p.where === 'characters').map((p) => p.problem)).toEqual([
      expect.stringContaining(`"${named[0]}" already appeared`),
    ]);
    expect(errors(reused)).toEqual([]);
    const noCast = example('single');
    expect(comicSummary(noCast).castKinds).toEqual([]);
    expect(comicSummary(pageScript()).castKinds).toBeUndefined();
  });
});

describe('creative history', () => {
  const saved = {
    script: process.env.TRACETOON_GH_SCRIPT,
    prs: process.env.FAKE_GH_PRS,
    log: process.env.FAKE_GH_LOG,
  };
  afterEach(() => {
    for (const [key, value] of Object.entries({
      TRACETOON_GH_SCRIPT: saved.script,
      FAKE_GH_PRS: saved.prs,
      FAKE_GH_LOG: saved.log,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  test('reads compact choices, keeps old fields unknown and performs no network read offline', () => {
    process.env.TRACETOON_GH_SCRIPT = resolve(import.meta.dir, 'fake-gh.ts');
    process.env.FAKE_GH_LOG = join(tempDir(), 'gh.jsonl');
    const log = process.env.FAKE_GH_LOG;
    process.env.FAKE_GH_PRS = JSON.stringify([
      { number: 1, body: encodeMeta({ v: 1, style: 'noir' }) },
      {
        number: 2,
        body: encodeMeta({
          v: 1,
          style: 'custom ink',
          comic: {
            layoutFamily: 'diagonal',
            panelCount: 2,
            titleTreatment: 'none',
            castKinds: ['creature'],
            castNames: ['Captain Vex', 'pip'],
            styleFamily: 'ink',
            genre: 'Space-Opera',
            secret: 'must not escape',
          } as any,
        }),
      },
    ]);
    const truth = prTruth(makeRepo().root, { noGh: true });
    expect(recentComics(truth, { offline: true })).toEqual([]);
    expect(existsSync(log!)).toBe(false);
    const history = recentComics(truth);
    expect(history).toEqual([
      {
        style: 'custom ink',
        styleFamily: 'ink',
        layoutFamily: 'diagonal',
        panelCount: 2,
        titleTreatment: 'none',
        castKinds: ['creature'],
        castNames: ['captain vex', 'pip'],
        genre: 'space-opera',
      },
      { style: 'noir' },
    ]);
    expect(JSON.stringify(history)).not.toContain('secret');
    expect(recentStyles(truth)).toEqual(['custom ink', 'noir']);
  });
});

describe('genre first, rotated', () => {
  const withGenre = (genre?: string) => {
    const s = example('vertical');
    if (genre === undefined) delete s.genre;
    else s.genre = genre;
    return s;
  };
  const recent = (...genres: string[]) => genres.map((genre) => ({ genre }));

  test('a composed script must name its genre; legacy scripts need not', () => {
    expect(errors(checkScript(withGenre())).map((p) => p.where)).toContain('genre');
    expect(errors(checkScript(withGenre('space-opera')))).toEqual([]);
    expect(errors(checkScript(withGenre('submarine disaster movie')))).toEqual([]);
    expect(errors(checkScript(withGenre('x'.repeat(41)))).map((p) => p.where)).toContain(
      'genre',
    );
    expect(errors(checkScript(pageScript())).some((p) => p.where === 'genre')).toBe(false);
  });

  test('the assigned genre is required; a request or a pin decides instead', () => {
    const s = withGenre('Space-Opera');
    // Just the genre, without the offer's cast, setting and layout, so only the genre rule is tested.
    const offer = (id: string) => [{ id, name: id, setting: '', archetypes: [], props: [], jokeHooks: [] }];
    expect(errors(checkScript(s, { genreOptions: offer('space-opera') }))).toEqual([]);
    expect(errors(checkScript(s, { genreOptions: offer('anime-fantasy') }))[0]!.problem).toContain(
      'genres take turns',
    );
    // A genre that was never offered can't slip past the offer's cast and style checks.
    expect(errors(checkScript(withGenre('pirates'), { genreOptions: offer('anime-fantasy') }))[0]!.where).toBe('genre');
    expect(
      errors(checkScript({ ...s, request: 'a space opera please' }, { genreOptions: offer('anime-fantasy') })),
    ).toEqual([]);
    expect(
      errors(checkScript(s, { genreOptions: offer('anime-fantasy'), pinnedGenre: 'space-opera' })),
    ).toEqual([]);
    expect(errors(checkScript(s, { pinnedGenre: 'caper' }))[0]!.problem).toContain(
      'pins the genre',
    );
    // A pinned phrase longer than the usual limit is still satisfiable.
    const long = 'a slow-burn submarine disaster movie set in 1962';
    expect(long.length).toBeGreaterThan(40);
    expect(errors(checkScript(withGenre(long), { pinnedGenre: long }))).toEqual([]);
    expect(errors(checkScript(withGenre(long))).map((p) => p.where)).toContain('genre');
    // Recent comics no longer block a genre: the rotation decides.
    expect(errors(checkScript(s, { recentComics: recent('space-opera', 'space-opera') }))).toEqual([]);
  });

  test('archetypes pass; a specific franchise character only warns, unless requested', () => {
    const s = withGenre('space-opera');
    s.characters[0]!.description = 'a grizzled starship captain in a generic uniform';
    expect(checkScript(s).some((p) => p.problem.includes('generalize'))).toBe(false);
    s.characters[0]!.description = 'Captain Picard on the bridge';
    const found = checkScript(s);
    expect(errors(found)).toEqual([]);
    expect(found.find((p) => p.problem.includes('generalize'))!.where).toBe(
      'characters[0].description',
    );
    expect(
      checkScript({ ...s, request: 'Picard, please' }).some((p) => p.problem.includes('generalize')),
    ).toBe(false);
    // Everyday software words are not franchise names.
    s.characters[0]!.description = 'an enterprise architect who checks the line terminator';
    expect(checkScript(s).some((p) => p.problem.includes('generalize'))).toBe(false);
  });

  test('the genre is recorded and sent to the image model with the archetype rule', () => {
    const s = withGenre('Pirates');
    expect(comicSummary(s).genre).toBe('pirates');
    expect(pagePrompt(s)).toContain('Genre: High-seas pirates');
    expect(artPrompt(s.panels[0]!, 0, s)).toContain('Genre: High-seas pirates');
    expect(pagePrompt(s)).toContain('genre parody of familiar character types and settings is welcome');
    expect(pagePrompt(withGenre())).not.toContain('Genre:');
    // A user request decides the cast: the genre line no longer forbids named characters.
    const asked = { ...s, request: 'the crew of a famous starship' };
    expect(pagePrompt(asked)).toContain('Genre: High-seas pirates');
    expect(pagePrompt(asked)).not.toContain("never any specific work's characters");
  });

  test('genres take turns: only ready genres, never-used first per branch, pins win', () => {
    const ids = (r: string[], seed = 'a') => freshGenres(r, seed).map((g) => g.id);
    expect(ids([])).toEqual(ids([]));
    expect(new Set(ids([]))).toEqual(new Set(GENRES.filter((g) => g.status === 'ready').map((g) => g.id)));
    // Turn order over a fixed catalog, so it holds however many genres are ready.
    const shipped = GENRES.filter((g) => ['space-opera', 'anime-fantasy', 'anime-scifi'].includes(g.id));
    const turns = (r: string[]) => freshGenres(r, 'a', shipped).map((g) => g.id);
    expect(turns(['space-opera', 'anime-fantasy', 'anime-scifi'])).toEqual(['anime-scifi', 'anime-fantasy', 'space-opera']);
    expect(turns(['anime-fantasy', 'space-opera', 'anime-scifi'])).toEqual(['anime-scifi', 'space-opera', 'anime-fantasy']);
    expect(genreOptions(['space-opera', 'anime-scifi'], { seed: 'x', catalog: shipped }).map((g) => g.id)).toEqual(['anime-fantasy']);
    expect(genreOptions([], { pinned: 'noir-detective' })[0]!.name).toBe('Noir detective');
    expect(genreOptions([], { pinned: 'cozy bakery' })[0]!.id).toBe('cozy bakery');
    for (const g of GENRES)
      for (const style of g.styles) expect(styleById(style)?.id ?? `${g.id}: ${style}`).toBe(style);
  });
});

describe('composition CLI and cache', () => {
  test('a comic needs a pull request behind it: no evidence, or a story about something else, is refused', () => {
    const repo = makeRepo();
    repo.commit('feature.ts', 'export const ready = true;', 'feat: ready');
    const scratch = tempDir();
    const env = {
      ...process.env,
      TRACETOON_CONFIG: join(scratch, 'config.json'),
      CLAUDE_CONFIG_DIR: scratch,
      CODEX_HOME: scratch,
      GEMINI_HOME: scratch,
      ANTIGRAVITY_HOME: scratch,
      TRACETOON_GH_SCRIPT: resolve(import.meta.dir, 'fake-gh.ts'),
      TRACETOON_CODEX_BIN: resolve(import.meta.dir, 'fake-codex.ts'),
      FAKE_CODEX_LOG: join(scratch, 'codex.jsonl'),
    };
    writeFileSync(env.TRACETOON_CONFIG, JSON.stringify({ imageConsent: ['codex'] }));
    const cli = (...args: string[]) => {
      const r = spawnSync(process.execPath, [CLI, '--json', ...args], {
        cwd: repo.root,
        env,
        encoding: 'utf8',
      });
      let json: any;
      try {
        json = JSON.parse(r.stdout);
      } catch {
        json = undefined;
      }
      return { code: r.status, json };
    };
    // A bare run: no digest, no diff, no context. Any script is refused.
    const bare = cli('task', 'begin');
    expect(bare.code).toBe(0);
    writeFileSync(join(bare.json.runDir, 'comic.json'), JSON.stringify(example('comparison')));
    for (const verb of ['art', 'prompts', 'render', 'reroll']) {
      const r = cli('comic', verb, '--run', bare.json.run);
      expect({ verb, code: r.code, errorCode: r.json?.errorCode }).toEqual({
        verb,
        code: 1,
        errorCode: 'NO_PR_EVIDENCE',
      });
    }
    expect(r_existsArt(bare.json.runDir)).toBe(false);
    // A real run, but the story's terms never appear in the change: `comic art` won't draw it.
    const d = cli('digest', '--offline');
    expect(cli('context', '--offline').code).toBe(0);
    // The example stories are set in a classic genre the user asked for, not the rotation's.
    writeFileSync(join(d.json.runDir, 'comic.json'), JSON.stringify({ ...example('comparison'), request: 'an everyday office comic' }));
    const about = cli('comic', 'art', '--provider', 'codex');
    expect(about.code).toBe(1);
    expect(about.json.errorCode).toBe('COMIC_NOT_ABOUT_THIS_PR');
    expect(about.json.error).toContain('anchor terms');
    expect(r_existsArt(d.json.runDir)).toBe(false);
  });

  test('changed composition regenerates art and refuses stale output; format rerolls need matching beats', () => {
    const repo = makeRepo();
    // A comic is drawn only for a change it is about: the change uses the story's anchor term.
    const term = example('comparison').anchor!.terms[0]!;
    repo.commit('feature.ts', `export const ready = true; // ${term}`, 'feat: ready');
    const scratch = tempDir();
    const env = {
      ...process.env,
      TRACETOON_CONFIG: join(scratch, 'config.json'),
      CLAUDE_CONFIG_DIR: scratch,
      CODEX_HOME: scratch,
      GEMINI_HOME: scratch,
      ANTIGRAVITY_HOME: scratch,
      TRACETOON_GH_SCRIPT: resolve(import.meta.dir, 'fake-gh.ts'),
      TRACETOON_CODEX_BIN: resolve(import.meta.dir, 'fake-codex.ts'),
      FAKE_CODEX_LOG: join(scratch, 'codex.jsonl'),
    };
    writeFileSync(env.TRACETOON_CONFIG, JSON.stringify({ imageConsent: ['codex'] }));
    const cli = (...args: string[]) => {
      const r = spawnSync(process.execPath, [CLI, '--json', ...args], {
        cwd: repo.root,
        env,
        encoding: 'utf8',
      });
      return { code: r.status, json: JSON.parse(r.stdout) as any };
    };
    const d = cli('digest', '--offline');
    expect(cli('context', '--offline').code).toBe(0);
    const run = d.json.runDir;
    // The example stories are set in a classic genre the user asked for, not the rotation's.
    const s = { ...example('comparison'), request: 'an everyday office comic' };
    writeFileSync(join(run, 'comic.json'), JSON.stringify(s));
    writeFileSync(join(run, 'body.md'), 'Makes saving clearer.');
    expect(cli('comic', 'art', '--provider', 'codex').code).toBe(0);
    expect(cli('comic', 'render').code).toBe(0);
    expect(cli('render').code).toBe(0);
    const calls = () =>
      readFileSync(env.FAKE_CODEX_LOG, 'utf8').trim().split('\n').length;
    const first = calls();
    expect(cli('comic', 'art', '--provider', 'codex').code).toBe(0);
    expect(calls()).toBe(first);
    s.composition!.title.mode = 'none';
    writeFileSync(join(run, 'comic.json'), JSON.stringify(s));
    expect(cli('render').json.error).toContain('stale');
    expect(cli('comic', 'render').json.error).toContain('earlier script');
    expect(cli('comic', 'art', '--provider', 'codex').code).toBe(0);
    expect(calls()).toBeGreaterThan(first);
    expect(cli('comic', 'render').code).toBe(0);
    expect(cli('render').code).toBe(0);
    expect(cli('comic', 'reroll', '--format', 'movie-poster').json.error).toContain(
      'rewrite the story',
    );
    expect(cli('comic', 'reroll', '--format', '4koma').json.error).toContain(
      'rewrite the story',
    );
    // A gag strip needs a setup, a build and a punchline: three beats or more.
    expect(cli('comic', 'reroll', '--format', 'strip').json.error).toContain(
      'rewrite the story',
    );
    expect(cli('comic', 'reroll', '--format', 'splash').code).toBe(0);
    const rerolled = JSON.parse(readFileSync(join(run, 'comic.json'), 'utf8'));
    expect(rerolled.composition.family).toBe('hero-inset');
    expect(rerolled.composition.title.mode).toBe('none');
    expect(rerolled.layout).toBeUndefined();
    // Printing host-tool prompts cannot make old art current. Saving a fresh
    // page to the requested path can, without invoking a paid provider.
    rerolled.composition.title.mode = 'heading';
    writeFileSync(join(run, 'comic.json'), JSON.stringify(rerolled));
    const prompts = cli('comic', 'prompts');
    expect(prompts.code).toBe(0);
    expect(cli('comic', 'render').json.error).toContain('earlier script');
    const file = prompts.json.prompts[0].saveTo;
    writeFileSync(file, Buffer.concat([readFileSync(file), Buffer.from([0])]));
    expect(cli('comic', 'render').code).toBe(0);
    expect(
      JSON.parse(readFileSync(join(run, 'art/manifest.json'), 'utf8')).provider,
    ).toBe('host');
    expect(cli('render').code).toBe(0);
    const freshPage = readFileSync(file);
    rerolled.style = 'clean pencil on warm paper';
    writeFileSync(join(run, 'comic.json'), JSON.stringify(rerolled));
    Object.assign(env, { FAKE_CODEX_MAKE: '0' });
    expect(
      cli('comic', 'art', '--lettering', 'overlay', '--provider', 'codex').code,
    ).not.toBe(0);
    expect(
      JSON.parse(readFileSync(join(run, 'art/manifest.json'), 'utf8')).fingerprint,
    ).toBe(artFingerprint(rerolled, 'overlay'));
    // Simulate a panel completed before a failed API batch: the retry must keep it.
    writeFileSync(join(run, 'art', 'panel-1.png'), freshPage);
    delete (env as Record<string, string | undefined>).FAKE_CODEX_MAKE;
    expect(
      cli('comic', 'art', '--lettering', 'overlay', '--provider', 'codex').code,
    ).toBe(0);
    expect(readFileSync(join(run, 'art', 'panel-1.png'))).toEqual(freshPage);
  });
});

describe('technical anchor', () => {
  const where = (s: ComicScript, opts = {}) =>
    checkScript(s, opts).map((p) => `${p.severity ?? 'error'} ${p.where}`);

  test('composed scripts must say what change they show; legacy scripts still pass', () => {
    const s = example('single');
    delete s.anchor;
    expect(where(s)).toContain('error anchor');
    expect(errors(checkScript(pageScript()))).toEqual([]);
  });

  test('a real term must be lettered so the picture ties back to the PR', () => {
    const s = example('single');
    expect(errors(checkScript(s))).toEqual([]);
    s.panels[0]!.dialogue = s.panels[0]!.dialogue.filter((d) => d.kind !== 'sign');
    const problems = errors(checkScript(s));
    expect(problems.map((p) => p.where)).toEqual(['anchor.terms']);
    expect(problems[0]!.problem).toContain('"open handle"');
    // Case, spacing and quotes don't matter.
    s.panels[0]!.dialogue.push({
      speaker: 'caption',
      kind: 'sign',
      text: '`Open  Handle`',
    });
    expect(errors(checkScript(s))).toEqual([]);
  });

  test('anchor fields are validated and unlabeled mappings warn', () => {
    const s = example('single');
    s.anchor = { change: ' ', terms: [], mapping: [] };
    expect(where(s)).toEqual(
      expect.arrayContaining([
        'error anchor.change',
        'error anchor.terms',
        'error anchor.mapping',
      ]),
    );
    s.anchor = {
      change: 'Closes a leaked handle.',
      terms: ['a', 'b', 'c', 'd', 'e'],
      mapping: [{ visual: 'the tap', technical: 'x' }],
    };
    expect(where(s)).toContain('error anchor.terms');
    const unlabeled = example('single');
    unlabeled.anchor!.mapping.push({ visual: 'the wrench', technical: 'the fix' });
    expect(where(unlabeled)).toContain('warning anchor.mapping[1]');
    expect(where(unlabeled)).not.toContain('warning anchor.mapping[0]');
  });

  test('terms the PR never mentions warn when evidence is available', () => {
    const s = example('single');
    expect(
      where(s, { evidenceText: 'fix: close the open handle in reader.ts' }),
    ).not.toContain('warning anchor.terms');
    expect(where(s, { evidenceText: 'fix: close the reader' })).toContain(
      'warning anchor.terms',
    );
  });

  test('signs are words in the scene; legacy labels warn and draw the same way', () => {
    const s = example('single');
    const sign = s.panels[0]!.dialogue.find((d) => d.kind === 'sign')!;
    const prompt = pagePrompt(s);
    expect(prompt).toContain(
      'written on the tiny open tap as a natural part of the scene',
    );
    expect(prompt).toContain('"open handle"');
    expect(prompt).not.toContain('leader line');
    expect(prompt).not.toContain('typewriter');
    expect(transcript(s)).toContain('[on the tiny open tap: open handle]');
    expect(composePage(s, [])).toContain('open handle');
    expect(where(s).filter((w) => w.startsWith('error'))).toEqual([]);
    sign.kind = 'label';
    expect(where(s)).toContain('warning panels[0].dialogue[1].kind');
    expect(pagePrompt(s)).not.toContain('leader line');
    expect(pagePrompt(s)).toContain('written on the tiny open tap');
  });

  test('the anchor is local reasoning: editing it keeps cached art', () => {
    const s = example('single');
    const before = artFingerprint(s, 'model');
    s.anchor!.change = 'A reworded private note.';
    expect(artFingerprint(s, 'model')).toBe(before);
  });
});
