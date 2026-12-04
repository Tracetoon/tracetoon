/**
 * Genre packages carry word lists, never regular expressions (genre/words.ts).
 * The anime-fantasy package's lists replaced the isekai code's regexes; on
 * every text the genre itself contains, plus PR-like phrases, each list must
 * agree with the regex it replaced.
 */
import { describe, expect, test } from 'bun:test';
import { wordMatcher, wordProblem } from '../src/comic/genre/words.ts';
import { GENRE, ISEKAI_MEMES, PREMISES, STAPLES, ANIME_MEMES } from './isekaiEngine.ts';
import { OLD_OFFICE_JOKE, OLD_OFFICE_PLACE, OLD_SETTING_WORDS, OLD_SPECIES_WORDS, OLD_STAPLE_TOPICS } from './fixtures/isekaiRegexOracle.ts';

const pkg = GENRE.package!;
const PR_PHRASES = [
  'Add a benchmark dashboard for test performance', 'Fix installer crash on Windows during first-run setup', 'first run wizard', 'speed up the cache, 3x faster',
  'bump to v2', 'migrate config to the new settings file', 'remove dead code', 'opt-out of telemetry', 'sign in with a token', 'round-trip export and import',
  'over-engineered retry loop', 'cross platform paths on macOS', 'feature flags for plugins', 'as a service', 'ported to Rust', 'breaking change in the API',
  'renamed labels', 'upgraded dependencies', 'health check endpoint', 'multi-agent workspace', 'every host gets a hook', 'all users see it', 'a regression leaked',
  'Fill out form 27b in triplicate', 'fill these out', 'forms 12-b', 'the clerk\'s desk', 'a front window', 'ledger room', 'lizardfolk woman', 'catfolk scout',
  'beastwoman', 'kemonomimi girl', 'anthropomorphic fox', 'a boss chamber', 'treasure vault', 'woods', 'crossroads', 'riverbank', 'harbour', 'duelling ground',
  'training yard', 'battlements', 'the bureaucracy', 'red tape', 'a desk job', 'the receptionist', 'overtime', 'middle manager', 'a memo',
];
const corpus = [
  ...PR_PHRASES,
  ...pkg.settings!.settings.flatMap((s) => [s.label, ...s.examples, ...s.examples.map((e) => `${e} in ${s.label}`)]),
  ...STAPLES.flatMap((s) => [s.name, s.what, ...s.cues, ...s.jokeHandles]),
  ...ANIME_MEMES.flatMap((m) => [m.name, m.allusion, ...(m.cues ?? [])]),
  ...ISEKAI_MEMES.flatMap((m) => [m.title, m.meme, m.use, ...(m.props ?? []), m.setting ?? '']),
  ...Object.values(PREMISES).flatMap((p) => [p.label, p.premise]),
  ...Object.values(pkg.presentation!.archetypes).flatMap((p) => [p.presentation, p.look ?? '', ...p.notOnPage]),
].filter(Boolean);

const disagreements = (words: string[], re: RegExp) => {
  const m = wordMatcher(words);
  return corpus.filter((t) => m.test(t) !== re.test(t));
};

describe('word lists agree with the regexes they replaced', () => {
  test(`the corpus is large (${corpus.length} texts)`, () => expect(corpus.length).toBeGreaterThan(3000));
  test('settings', () => {
    for (const s of pkg.settings!.settings) expect([s.id, disagreements(s.words, OLD_SETTING_WORDS[s.id]!)]).toEqual([s.id, []]);
    expect(pkg.settings!.settings.map((s) => s.id).sort()).toEqual(Object.keys(OLD_SETTING_WORDS).sort());
  });
  test('office places and office parody', () => {
    expect(disagreements(pkg.settings!.officeParody!.places, OLD_OFFICE_PLACE)).toEqual([]);
    expect(disagreements(pkg.settings!.officeParody!.jokes, OLD_OFFICE_JOKE)).toEqual([]);
  });
  test('species words', () => expect(disagreements(pkg.presentation!.speciesWords!, OLD_SPECIES_WORDS)).toEqual([]));
  test('staple topics', () => {
    for (const [id, re] of Object.entries(OLD_STAPLE_TOPICS)) {
      const s = STAPLES.find((x) => x.id === id)!;
      expect([id, disagreements(s.topics!, re)]).toEqual([id, []]);
    }
  });
});

describe('the word syntax', () => {
  test('words, phrases, wildcards and numbers', () => {
    const m = wordMatcher(['first run', 'bureaucra*', '*folk', 'v#', 'form #*']);
    expect(m.test('the first-run wizard')).toBe(true);
    expect(m.test('first_run')).toBe(true);
    expect(m.test('firstrun')).toBe(false);
    expect(m.exec('Pure bureaucracy!')).toBe('bureaucracy');
    expect(m.test('a catfolk scout')).toBe(true);
    expect(m.test('folklore')).toBe(false);
    expect(m.test('bump to v12')).toBe(true);
    expect(m.test('a v12x engine')).toBe(false);
    expect(m.exec('Fill out Form 27b now')).toBe('Form 27b');
  });
  test('regex syntax is refused, never compiled', () => {
    for (const bad of ['(a|b)+', 'a.*b', '[a-z]+', 'x{1,100}', 'a**', '\\d+', '']) expect(wordProblem(bad)).toBeDefined();
    // A refused word is skipped: the matcher stays a plain, safe word list.
    expect(wordMatcher(['(a+)+$', 'ok']).test('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!')).toBe(false);
  });
  test('matching stays fast on long hostile input', () => {
    const m = wordMatcher(['*folk', 'bureaucra*', 'x* y*', '#*']);
    const long = 'a'.repeat(200_000) + ' ' + '1'.repeat(50_000);
    const t = performance.now();
    m.test(long);
    expect(performance.now() - t).toBeLessThan(500);
  });
});
