/**
 * Genre packages are data, safe for anyone to write and share: the built-in
 * genres are packages in genres/ held to the same validator as a user's, a
 * user's package folder gets the whole genre engine, and anything that isn't
 * the documented data is refused.
 */
import { describe, expect, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { BUILT_IN_GENRE_FILES, lazyArray, readGenreFiles, readPackagedGenreFiles } from '../src/comic/genre/builtins.ts';
import { validatePackage } from '../src/comic/genre/schema.ts';
import { readGenrePath } from '../src/comic/genre/load.ts';
import { parseGenreFile } from '../src/comic/genre/manifest.ts';
import { MANIFEST, PACKAGE_FILES, type PackageFileName } from '../src/comic/genre/types.ts';
import { GENRES, genreOptions, prTopicText } from '../src/comic/genres.ts';
import { promptLint } from '../src/comic/providers.ts';
import { checkScript, errors } from '../src/comic/script.ts';
import type { ComicScript } from '../src/comic/types.ts';
import { pageScript } from './pageScript.ts';

const root = resolve(import.meta.dir, '..');
const genresDir = join(root, 'genres');
const packages = readdirSync(genresDir).filter((n) => statSync(join(genresDir, n)).isDirectory());

describe('built-in genres are packages: data only, validated like a user’s', () => {
  test('genres/ holds only genre.md manifests and JSON data files', () => {
    for (const name of readdirSync(genresDir)) expect([name, statSync(join(genresDir, name)).isDirectory()]).toEqual([name, true]);
    for (const p of packages)
      for (const f of readdirSync(join(genresDir, p))) expect([p, f, f === MANIFEST || f in PACKAGE_FILES]).toEqual([p, f, true]);
  });

  test('every built-in package passes the validator users get, with no errors', () => {
    for (const p of packages) {
      const r = readGenrePath(join(genresDir, p), undefined, []);
      expect([p, r.problems.filter((x) => x.severity !== 'warning')]).toEqual([p, []]);
      expect(GENRES.find((g) => g.id === r.genre!.id)).toBeDefined();
    }
    expect(GENRES).toHaveLength(packages.length);
  });

  test('every body note is a decided fact: the image prompt never reads it as a menu', () => {
    for (const g of GENRES)
      for (const [base, b] of Object.entries(g.package?.presentation?.bases ?? {}))
        if (b.bodyNote) expect([g.id, base, promptLint(`Characters: A: a character; ${b.bodyNote}.`)]).toEqual([g.id, base, []]);
  });

  test('the built-ins are every package and data file in genres/', () => {
    expect(BUILT_IN_GENRE_FILES.map((g) => g.dir)).toEqual([...packages].sort());
    expect(BUILT_IN_GENRE_FILES).toEqual(readGenreFiles(genresDir));
  });

  test('a packaged build reads the same packages from its assets/genres', () => {
    const assets = mkdtempSync(join(tmpdir(), 'tt-genre-assets-'));
    cpSync(genresDir, join(assets, 'genres'), { recursive: true });
    mkdirSync(join(assets, 'genres', 'not-a-package'));
    expect(readPackagedGenreFiles(assets)).toEqual(readGenreFiles(genresDir));
    expect(readPackagedGenreFiles(assets)).toEqual(BUILT_IN_GENRE_FILES);
  });

  test('a packaged build without assets/genres fails clearly instead of running with no genres', () => {
    const assets = mkdtempSync(join(tmpdir(), 'tt-genre-assets-'));
    expect(() => readPackagedGenreFiles(assets)).toThrow(/built-in genres were not found in .*genres.*TRACETOON_ASSETS/s);
    mkdirSync(join(assets, 'genres'));
    expect(() => readPackagedGenreFiles(assets)).toThrow('built-in genres were not found');
    expect(() => readPackagedGenreFiles(undefined)).toThrow('built-in genres were not found');
  });

  test('the genres load on first use, not at startup, and then act as a plain array', () => {
    let loads = 0;
    const list = lazyArray(() => (loads++, ['b', 'a']));
    expect(loads).toBe(0);
    expect(Array.isArray(list)).toBe(true);
    expect(list.length).toBe(2);
    expect([...list].sort()).toEqual(['a', 'b']);
    expect(list).toEqual(['b', 'a']);
    expect(list.map((x) => x.toUpperCase())).toEqual(['B', 'A']);
    expect(loads).toBe(1);
    let failures = 0;
    const broken = lazyArray<string>(() => {
      failures++;
      throw new Error('missing');
    });
    expect(() => broken.length).toThrow('missing');
    expect(() => broken[0]).toThrow('missing');
    expect(failures).toBe(2);
  });

  test('no genre code: the engine never names a genre or an archetype', () => {
    const dir = join(root, 'src/comic/genre');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts') && !n.endsWith('.generated.ts'))) {
      const text = readFileSync(join(dir, f), 'utf8');
      expect([f, /anime-fantasy|space-opera|isekai\b|\b[MPN][0-9]{2}\b/.exec(text.replace(/\/\*\*[\s\S]*?\*\/|\/\/.*$/gm, ''))?.[0]]).toEqual([f, undefined]);
    }
  });
});

/** A small but complete package: every engine feature, none of the built-in data. */
function writePackage(dir: string, edit: Partial<Record<PackageFileName | typeof MANIFEST, unknown>> = {}) {
  mkdirSync(dir, { recursive: true });
  const archetype = (id: string, category: string, extra: object = {}) => ({
    id, title: `The ${id} archetype`, category, core: 'A role.', look: 'A look.', engine: 'An engine.', kit: 'A kit.', variants: ['one'],
    default_species: 'human', functions: ['utility'], signature_family: `family_${id}`, age_presentation: 'adult', romance_default: 'off', preset_eligibility: ['crew'], ...extra,
  });
  const files: Record<string, unknown> = {
    [MANIFEST]: `---\nid: pocket-saga\nname: Pocket saga\nsetting: a pocket universe of lighthouses\naudience: a long-time lighthouse fan\narchetypes:\n  - keeper\nprops:\n  - lamp\nstyles:\n  - webcomic\n---\nKeep it kind.\n`,
    'archetypes.json': {
      archetypes: [
        archetype('L1', 'main'), archetype('L2', 'main'),
        archetype('C1', 'party', { functions: ['damage'] }), archetype('C2', 'party'), archetype('C3', 'party', { default_species: 'gull' }),
        archetype('W1', 'world'), archetype('W2', 'world'),
      ],
      presets: { crew: { label: 'A crew', scope: 'crew', main_pool: ['L1', 'L2'], party_pool: ['C1', 'C2', 'C3'], support_count: [2, 3], required_functions: ['utility'], world_pool: ['W1', 'W2'] } },
      generation_config: { mascot_ids: ['C3'] },
      visual_dimensions: { recognition_rule: 'Silhouette first.' },
    },
    'casting.json': {
      dependencies: [{ rule: 'needs_damage', main: 'L2', supporter: { functions_any: ['damage'] }, message: 'L2 needs a fighter.' }],
      caps: [{ rule: 'mascot_cap', count: { ids_in: 'mascot_ids' }, message: 'At most {cap} gulls; found {count}.' }],
      on_page: { companions: 1, contacts: 1 },
      cooldowns: { settings: 1 },
    },
    'settings.json': {
      settings: [
        { id: 'tower', label: 'a lighthouse tower', examples: ['the lamp room'], words: ['tower', 'lamp room'] },
        { id: 'shore', label: 'the shore', examples: ['a tide pool'], words: ['shore', 'tide pool*'] },
      ],
      officeParody: { places: ['office', 'desk'], jokes: ['paperwork'] },
    },
    'staples.json': [{ id: 'the-storm', name: 'The storm', what: 'A storm hits.', cues: ['rain'], jokeHandles: ['the lamp blows out'], topics: ['outage', 'fail*'], series: ['a', 'b', 'c'], sources: ['notes'] }],
    'memes.json': [{ id: 'the-wave', name: 'The wave', allusion: 'A wave says hello.', series: 'none', evidence: { tier: 'fandom_trope', url: 'https://example.com/wave' }, suits: ['C3'] }],
    'presentation.json': { bases: { human: { bodyNote: 'a human body', flagSpeciesWords: true } }, speciesWords: ['gullfolk'], archetypes: { C3: { base: 'human', presentation: 'A person with a gull feather cape.', notOnPage: ['a beak'], confidence: 'high', sources: ['notes'] } } },
    ...edit,
  };
  for (const [name, value] of Object.entries(files))
    if (value !== undefined) writeFileSync(join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
  return dir;
}

describe('a user package gets the whole engine', () => {
  const dir = writePackage(join(mkdtempSync(join(tmpdir(), 'tracetoon-genre-')), 'pocket-saga'));
  const read = readGenrePath(dir, 'user');
  const genre = read.genre!;

  test('it loads, validated, with its data', () => {
    expect(read.problems.filter((p) => p.severity !== 'warning')).toEqual([]);
    expect(Object.keys(genre.package!).sort()).toEqual(['archetypes', 'casting', 'memes', 'presentation', 'settings', 'staples']);
    expect(genre.audience).toBe('a long-time lighthouse fan');
  });

  test('each comic gets a generated cast, a setting and a trope offer, held by the check', () => {
    for (let i = 0; i < 30; i++) {
      const o = genreOptions([], { pinned: 'pocket-saga', catalog: [genre], seed: `p${i}` })[0]!;
      const cast = o.generatedCast!;
      expect(['L1', 'L2']).toContain(cast.lead.archetype);
      // The dependency: L2 always comes with its fighter.
      if (cast.lead.archetype === 'L2') expect(cast.companions.map((m) => m.archetype)).toContain('C1');
      expect(cast.onPage).toEqual({ companions: 1, contacts: 1 });
      expect(['tower', 'shore']).toContain(o.assignedSetting!.id);
      expect(o.tropeOffer!.map((t) => t.id).sort()).toEqual(['the-storm', 'the-wave']);
    }
    const o = genreOptions([], { pinned: 'pocket-saga', catalog: [genre], seed: 'check' })[0]!;
    const cast = o.generatedCast!;
    const s = pageScript() as ComicScript;
    const script = {
      ...s, genre: 'pocket-saga', castPreset: 'crew', place: 'the front desk', setting: o.assignedSetting!.id,
      characters: [{ name: 'Ada', description: 'A gullfolk keeper.', archetype: 'C3' }, { name: 'Lu', description: 'A keeper.', archetype: cast.lead.archetype }],
      lead: { persona: cast.lead.archetype, name: 'Lu' },
      panels: s.panels.map((p) => ({ ...p, background: 'soft' as const })),
    } as ComicScript;
    const where = errors(checkScript(script, { genreOptions: [o], genres: [genre] })).map((p) => `${p.where}: ${p.problem}`).join('\n');
    expect(where).toContain('is office-like (desk)');
    if (cast.companions.some((m) => m.archetype === 'C3')) expect(where).toContain('says "gullfolk"');
  });

  test('extends reuses a built-in package with its own manifest and files', () => {
    const ext = join(mkdtempSync(join(tmpdir(), 'tracetoon-genre-')), 'cozy-isekai');
    mkdirSync(ext);
    writeFileSync(join(ext, MANIFEST), `---\nid: cozy-isekai\nname: Cozy isekai\nsetting: a quiet village in another world\nextends: anime-fantasy\nbrainstorm: off\narchetypes:\n  - isekai cast\nprops:\n  - teapot\n---\n`);
    writeFileSync(join(ext, 'settings.json'), JSON.stringify({ settings: [{ id: 'teahouse', label: 'a teahouse', examples: ['the tea counter'], words: ['teahouse', 'tea counter'] }] }));
    const g = readGenrePath(ext, 'user').genre!;
    expect(g.package!.archetypes).toBe(GENRES.find((x) => x.id === 'anime-fantasy')!.package!.archetypes);
    expect(g.audience).toBe('a long-time anime fantasy fan');
    expect(genreOptions([], { pinned: 'cozy-isekai', catalog: [...GENRES, g], seed: 'x' })[0]!.assignedSetting!.id).toBe('teahouse');
    expect(parseGenreFile(readFileSync(join(ext, MANIFEST), 'utf8')).genre!.extends).toBe('anime-fantasy');
  });
});

describe('package options the engine reads', () => {
  const withEras = (edit: (files: Record<string, any>) => void = () => {}) => {
    const dir = join(mkdtempSync(join(tmpdir(), 'tracetoon-genre-')), 'era-saga');
    writePackage(dir);
    const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
    const files: Record<string, any> = { 'archetypes.json': read('archetypes.json'), 'casting.json': read('casting.json'), 'memes.json': read('memes.json') };
    for (const a of files['archetypes.json'].archetypes) a.era = a.id === 'L2' ? 'classic' : 'modern';
    files['casting.json'].style_by_era = { modern: 'space-modern', classic: 'space-classic' };
    edit(files);
    for (const [f, v] of Object.entries(files)) writeFileSync(join(dir, f), JSON.stringify(v));
    return readGenrePath(dir, 'user');
  };

  test("style_by_era: the lead's era assigns the comic's style, and the check holds the script to it", () => {
    const g = withEras().genre!;
    const seen = new Map<string, string>();
    for (let i = 0; i < 40; i++) {
      const o = genreOptions([], { pinned: 'pocket-saga', catalog: [g], seed: `era${i}` })[0]!;
      seen.set(o.generatedCast!.lead.archetype, o.assignedStyle!);
    }
    expect(Object.fromEntries(seen)).toEqual({ L1: 'space-modern', L2: 'space-classic' });
  });

  test('style_by_era: every castable lead needs a mapped era, and every style must exist', () => {
    const noEra = withEras((f) => delete f['archetypes.json'].archetypes.find((a: { id: string }) => a.id === 'L1').era);
    expect(noEra.problems.map((p) => `${p.where}: ${p.problem}`).join('\n')).toContain('L1.era: is required');
    const badStyle = withEras((f) => (f['casting.json'].style_by_era.modern = 'no-such-style'));
    expect(badStyle.problems.map((p) => p.problem).join(' ')).toContain('"no-such-style" isn\'t a Tracetoon style id');
  });

  test('meme_offer weighted: memes that suit the cast are offered more often', () => {
    const g = withEras((f) => {
      f['memes.json'] = Array.from({ length: 12 }, (_, i) => ({ id: `m-${i}`, name: `Meme ${i}`, allusion: 'An allusion.', series: 's', evidence: { tier: 't', url: 'https://example.com' }, suits: i === 0 ? ['C3'] : [], priority: 50 }));
      f['casting.json'].meme_offer = 'weighted';
    }).genre!;
    let suited = 0;
    let withC3 = 0;
    for (let i = 0; i < 300; i++) {
      const o = genreOptions([], { pinned: 'pocket-saga', catalog: [g], seed: `w${i}` })[0]!;
      const cast = [o.generatedCast!.lead, ...o.generatedCast!.companions, ...o.generatedCast!.contacts].map((m) => m.archetype);
      if (!cast.includes('C3')) continue;
      withC3++;
      if (o.tropeOffer!.some((t) => t.id === 'm-0')) suited++;
    }
    // Uniform would offer m-0 about 1 time in 12; suited and weighted, about 1 in 4.
    expect(withC3).toBeGreaterThan(20);
    expect(suited / withC3).toBeGreaterThan(0.15);
  });

  test("Tracetoon's own footer and comments never match staple topics", () => {
    const g = readGenrePath(writePackage(join(mkdtempSync(join(tmpdir(), 'tracetoon-genre-')), 'g'), { 'staples.json': [{ id: 'the-storm', name: 'The storm', what: 'A storm hits.', cues: ['rain'], jokeHandles: ['the lamp blows out'], topics: ['session logs'], series: ['a', 'b', 'c'], sources: ['notes'] }] })).genre!;
    const footer = 'Adds a lamp.\n<sub>Assisted-by: Codex · description drafted from the session logs with Tracetoon</sub>\n<!-- tracetoon:meta session logs -->';
    expect(prTopicText(footer)).not.toContain('session logs');
    expect(genreOptions([], { pinned: 'pocket-saga', catalog: [g], seed: 'f', prText: footer })[0]!.tropeOffer!.length).toBeGreaterThan(0);
  });
});

describe('anything that is not the documented data is refused', () => {
  const fresh = (edit: Parameters<typeof writePackage>[1]) => readGenrePath(writePackage(join(mkdtempSync(join(tmpdir(), 'tracetoon-genre-')), 'g'), edit));
  const problems = (r: ReturnType<typeof readGenrePath>) => r.problems.filter((p) => p.severity !== 'warning').map((p) => `${p.where}: ${p.problem}`).join('\n');

  test('code or any other file in the folder', () => {
    const dir = writePackage(join(mkdtempSync(join(tmpdir(), 'tracetoon-genre-')), 'g'));
    writeFileSync(join(dir, 'hook.js'), 'process.exit(1)');
    const r = readGenrePath(dir);
    expect(r.genre).toBeUndefined();
    expect(problems(r)).toContain('hook.js: a genre package holds only genre.md and its JSON data files');
  });

  test('unknown keys, so a typo never silently changes a rule', () => {
    const r = fresh({ 'casting.json': { dependancies: [] } });
    expect(r.genre).toBeUndefined();
    expect(problems(r)).toContain('casting.json: dependancies: unknown field');
  });

  test('ids the package does not define', () => {
    expect(problems(fresh({ 'memes.json': [{ id: 'x', name: 'X', allusion: 'x', series: 's', evidence: { tier: 't', url: 'https://example.com' }, suits: ['NOPE'] }] }))).toContain('"NOPE" isn\'t a archetype in archetypes.json');
  });

  test('regular expressions instead of words', () => {
    const r = fresh({ 'settings.json': { settings: [{ id: 'tower', label: 'a tower', examples: ['x'], words: ['(a+)+$'] }] } });
    expect(problems(r)).toContain('settings.json: settings[0].words[0]');
  });

  test('oversized files and broken JSON', () => {
    expect(problems(fresh({ 'staples.json': 'x'.repeat(1_100_000) }))).toContain('keep each file under');
    expect(problems(fresh({ 'staples.json': '{not json' }))).toContain("staples.json: isn't valid JSON");
  });

  test('rules without the guide they rule', () => {
    const r = validatePackage({ 'casting.json': {} });
    expect(r.problems.map((p) => p.problem).join(' ')).toContain('needs archetypes.json');
  });
});
