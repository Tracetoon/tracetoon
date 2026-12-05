/**
 * Space opera on the genre engine: a research archetype guide (every
 * archetype modelled on real characters, written as a general type), staples,
 * settings, documented fan memes and audited bodies for its non-human cast.
 */
import { describe, expect, test } from 'bun:test';
import { generateCast, validateCast } from '../src/comic/genre/cast.ts';
import { engineFor } from '../src/comic/genre/engine.ts';
import { genreById, genreOptions } from '../src/comic/genres.ts';
import { negativeFor, pagePrompt, promptLint } from '../src/comic/providers.ts';
import { checkScript, errors, FRANCHISE_NAMES, OPEN_CHOICE } from '../src/comic/script.ts';
import { styleById } from '../src/comic/styles.ts';
import { wordMatcher } from '../src/comic/genre/words.ts';
import type { ComicScript } from '../src/comic/types.ts';
import { pageScript } from './pageScript.ts';

const GENRE = genreById('space-opera')!;
const SO = engineFor(GENRE)!;
const pkg = GENRE.package!;
const guide = pkg.archetypes!;

describe('the space-opera archetype guide', () => {
  test('a large guide across lead, crew and contact roles, every archetype anchored on real characters', () => {
    const by = (c: string) => guide.archetypes.filter((a) => a.category === c).length;
    expect(by('main')).toBeGreaterThanOrEqual(20);
    expect(by('party')).toBeGreaterThanOrEqual(40);
    expect(by('world')).toBeGreaterThanOrEqual(25);
    for (const a of guide.archetypes) {
      expect([a.id, (a.anchors ?? []).length >= 2]).toEqual([a.id, true]);
      for (const anchor of a.anchors ?? []) expect([a.id, (anchor.evidence_urls ?? []).every((u) => /^https?:\/\//.test(u))]).toEqual([a.id, true]);
    }
  });

  test('page-facing text names no franchise, character, ship or trademark', () => {
    for (const a of guide.archetypes)
      for (const t of [a.title, a.core, a.look, a.engine, a.kit, ...a.variants]) expect([a.id, FRANCHISE_NAMES.exec(t)?.[0]]).toEqual([a.id, undefined]);
    for (const s of pkg.staples!) for (const t of [s.name, s.what, ...s.cues, ...s.jokeHandles]) expect([s.id, FRANCHISE_NAMES.exec(t)?.[0]]).toEqual([s.id, undefined]);
    for (const m of pkg.memes!) for (const t of [m.name, m.allusion, ...(m.cues ?? [])]) expect([m.id, FRANCHISE_NAMES.exec(t)?.[0]]).toEqual([m.id, undefined]);
  });

  test('every preset casts valid, varied crews', () => {
    expect(Object.keys(SO.presetWeights)).toHaveLength(10);
    for (const preset of Object.keys(SO.presetWeights)) {
      const rosters = new Set<string>();
      for (let seed = 0; seed < 100; seed++) {
        const cast = generateCast(SO, preset, String(seed));
        const v = validateCast(SO, cast);
        expect([preset, v.mechanically_valid && v.passes_selected_editorial_policies]).toEqual([preset, true]);
        expect(cast.world_contacts!.length).toBeGreaterThan(0);
        rosters.add(cast.members.map((m) => m.archetype_id).sort().join(','));
      }
      expect([preset, rosters.size > 40]).toEqual([preset, true]);
    }
  });
});

describe('a space-opera comic', () => {
  const options = Array.from({ length: 60 }, (_, i) => genreOptions([], { pinned: 'space-opera', seed: `so${i}` })[0]!);

  test('gets a generated cast, a setting and a trope offer of staples and memes', () => {
    for (const o of options) {
      const c = o.generatedCast!;
      expect(SO.archetypes[c.lead.archetype]!.category).toBe('main');
      expect(c.companions.length).toBeGreaterThan(0);
      expect(c.lead.look.length).toBeGreaterThan(20);
      expect(SO.settings.map((s) => s.id)).toContain(o.assignedSetting!.id);
      expect(o.tropeOffer!.filter((t) => t.kind === 'staple').length).toBeGreaterThanOrEqual(2);
    }
    expect(new Set(options.map((o) => o.generatedCast!.lead.archetype)).size).toBeGreaterThan(12);
    expect(new Set(options.map((o) => o.generatedCast!.preset.id)).size).toBeGreaterThanOrEqual(8);
  });

  test('each setting is named by its own examples and by no other setting', () => {
    for (const s of SO.settings) {
      for (const e of s.examples) {
        expect([s.id, e, s.matcher.test(e)]).toEqual([s.id, e, true]);
        expect([s.id, e, SO.officePlace!.test(e)]).toEqual([s.id, e, false]);
      }
    }
  });

  test('the check holds the page to the cast, the setting and the adventure', () => {
    const option = options[0]!;
    const cast = option.generatedCast!;
    const setting = option.assignedSetting!;
    const s = pageScript() as ComicScript;
    const good = {
      ...s,
      genre: 'space-opera',
      castPreset: cast.preset.id,
      place: `${setting.examples[0]} in ${setting.label}`,
      setting: setting.id,
      characters: [{ name: 'Vex', description: 'A lean pilot in a scuffed flight jacket with a battered helmet under one arm.', archetype: cast.lead.archetype }],
      lead: { persona: cast.lead.archetype, name: 'Vex' },
      panels: s.panels.map((p) => ({ ...p, background: 'soft' as const, characters: [{ name: 'Vex', position: 'left' as const }] })),
    } as ComicScript;
    const opts = { genreOptions: [option] };
    const castErrors = (x: ComicScript) => errors(checkScript(x, opts)).filter((p) => /^(characters|lead|place|setting|castPreset)/.test(p.where));
    expect(castErrors(good)).toEqual([]);
    expect(castErrors({ ...good, characters: [...good.characters, { name: 'X', description: 'd', archetype: 'Z99' }] }).map((p) => p.where)).toContain('characters[1].archetype');
    expect(castErrors({ ...good, place: 'the quartermaster’s desk' }).map((p) => p.problem).join(' ')).toContain('office-like');
    expect(castErrors({ ...good, setting: 'nowhere' }).map((p) => p.where)).toContain('setting');
  });
});

describe('how non-human crew are drawn', () => {
  const nonHuman = guide.archetypes.filter((a) => a.default_species !== 'human');

  test('every non-human archetype has an audited presentation', () => {
    expect(nonHuman.length).toBeGreaterThan(30);
    for (const a of nonHuman) expect([a.id, !!pkg.presentation!.archetypes[a.id]]).toEqual([a.id, true]);
    for (const [id, p] of Object.entries(pkg.presentation!.archetypes)) {
      expect([id, p.notOnPage.length > 0]).toEqual([id, true]);
      expect([id, FRANCHISE_NAMES.exec(p.presentation)?.[0]]).toEqual([id, undefined]);
    }
  });

  test('the image prompt gets the body and the avoid-list, and the check refuses a misleading species word', () => {
    const [id, p] = Object.entries(pkg.presentation!.archetypes).find(([, x]) => pkg.presentation!.bases[x.base]?.bodyNote && pkg.presentation!.bases[x.base]?.flagSpeciesWords)!;
    const s = pageScript() as ComicScript;
    const script = { ...s, genre: 'space-opera', characters: [{ name: 'Orra', description: 'A tall figure with a decided design', archetype: id }], panels: s.panels.map((x) => ({ ...x, characters: [{ name: 'Orra', position: 'left' as const }] })) } as ComicScript;
    expect(pagePrompt(script)).toContain(pkg.presentation!.bases[p.base]!.bodyNote!);
    expect(negativeFor(script)).toContain(`Orra with ${p.notOnPage[0]}`);
    const word = pkg.presentation!.speciesWords!.find((w) => !w.includes('*') && !w.includes('#'));
    if (word) {
      const option = genreOptions([], { pinned: 'space-opera', seed: 'species' })[0]!;
      const withLead = { ...script, castPreset: option.generatedCast!.preset.id, characters: [{ name: 'Orra', description: `A ${word} navigator.`, archetype: id }] } as ComicScript;
      const msgs = errors(checkScript(withLead, { genreOptions: [{ ...option, generatedCast: { ...option.generatedCast!, companions: [...option.generatedCast!.companions, { ...option.generatedCast!.lead, archetype: id, role: 'companion' }] } }] })).map((x) => x.problem);
      expect(msgs.some((m) => m.includes('animal-headed'))).toBe(true);
    }
  });
});

describe('space opera v2: art, casts and offers that round 22 asked for', () => {
  const options = Array.from({ length: 200 }, (_, i) => genreOptions([], { pinned: 'space-opera', seed: `v2-${i}` })[0]!);
  const eraStyle = SO.rules.style_by_era!;

  test("the lead's era picks that era's comic style, and every era a lead can have has one", () => {
    for (const o of options) expect(o.assignedStyle).toBe(eraStyle[SO.archetypes[o.generatedCast!.lead.archetype]!.era!]);
    expect(new Set(options.map((o) => o.assignedStyle))).toEqual(new Set(['space-modern', 'space-classic']));
    for (const style of Object.values(eraStyle)) expect(styleById(style)).toBeDefined();
  });

  test('the era styles are drawn comics: no film, photo or painting words, and a sharp simplified set behind close-ups', () => {
    const notComic = /cinematic|film[- ]still|photo|bokeh|depth of field|skin texture|painterly|concept art|matte painting|movie poster/i;
    for (const style of Object.values(eraStyle)) {
      const s = pageScript({ style });
      s.panels[0]!.background = 'soft';
      const prompt = pagePrompt(s);
      expect([style, prompt.includes('It must look like a drawn comic')]).toEqual([style, true]);
      expect([style, promptLint(prompt)]).toEqual([style, []]);
      expect([style, notComic.exec(styleById(style)!.prompt)?.[0]]).toEqual([style, undefined]);
      expect([style, prompt.includes('out-of-focus')]).toEqual([style, false]);
    }
    expect(pagePrompt({ ...pageScript({ style: 'space-modern' }), panels: pageScript().panels.map((p) => ({ ...p, background: 'soft' as const })) })).toContain('kept sharp, no blur');
  });

  test('the creed-bound hunter always comes with the tiny ward', () => {
    for (const preset of ['bounty_hunt', 'frontier_crew', 'away_team'])
      for (let seed = 0; seed < 60; seed++) {
        const cast = generateCast(SO, preset, `ward-${seed}`);
        if (cast.members[0]!.archetype_id === 'M09') expect(cast.members.map((m) => m.archetype_id)).toContain('P27');
      }
  });

  test('no office parody in page-facing text, and every body is one decided design', () => {
    const jokes = wordMatcher(pkg.settings!.officeParody!.jokes);
    const places = wordMatcher(pkg.settings!.officeParody!.places.filter((w) => !w.startsWith('console')));
    const retired = new Set(SO.rules.retired_archetypes ?? []);
    for (const a of guide.archetypes.filter((x) => !retired.has(x.id))) {
      const p = pkg.presentation!.archetypes[a.id];
      for (const t of [a.title, p?.core ?? a.core, p?.look ?? a.look, a.engine, a.kit, ...(p?.variants ?? a.variants)])
        expect([a.id, jokes.exec(t) ?? places.exec(t)]).toEqual([a.id, undefined]);
    }
    for (const m of pkg.memes!) for (const t of [m.name, m.allusion, ...(m.cues ?? [])]) expect([m.id, jokes.exec(t) ?? places.exec(t)]).toEqual([m.id, undefined]);
    for (const [id, p] of Object.entries(pkg.presentation!.archetypes))
      for (const t of [p.presentation, p.look ?? '', p.core ?? '', ...(p.variants ?? [])]) expect([id, OPEN_CHOICE.exec(t)?.[0]]).toEqual([id, undefined]);
  });

  test('every body tell reads at page size: nothing fine, faint or tiny that round 23 found missing', () => {
    // Round 23's misses were a forehead ridge, wrist seams and port, a palm-sized drone and a pool of light.
    const tooSmall = /\b(fine|faint\w*|delicate|subtle\w*|port|pooling|palm-sized companion|seams circle)\b/i;
    for (const [id, p] of Object.entries(pkg.presentation!.archetypes)) expect([id, tooSmall.exec(p.presentation)?.[0]]).toEqual([id, undefined]);
    expect(pkg.presentation!.archetypes.P04!.presentation).not.toContain('ridge');
  });

  test('space opera is western: no anime anchors, no anime era, and a refilled lead pool', () => {
    const anime = /bebop|outlaw star|yamato|star blazers|macross|robotech|galactic heroes|gundam|harlock|emeraldas|space adventure cobra|galaxy express|trigun|space dandy|nadesico|evangelion|gurren|planetes|crest of the stars|dirty pair/i;
    for (const a of guide.archetypes) for (const anchor of a.anchors ?? []) expect([a.id, anime.exec(anchor.series)?.[0]]).toEqual([a.id, undefined]);
    for (const m of pkg.memes!) expect([m.id, anime.exec(m.series ?? '')?.[0]]).toEqual([m.id, undefined]);
    for (const st of pkg.staples ?? []) for (const series of st.series ?? []) expect([st.id, anime.exec(series)?.[0]]).toEqual([st.id, undefined]);
    expect(Object.keys(eraStyle).sort()).toEqual(['classic', 'modern']);
    expect(GENRE.styles).not.toContain('space-anime');
    const leads = guide.archetypes.filter((a) => a.category === 'main');
    // Removing the anime leads must not shrink the pool: it was 28 leads, 3 of them classic.
    expect(leads.length).toBeGreaterThanOrEqual(28);
    expect(leads.filter((a) => a.era === 'classic').length).toBeGreaterThanOrEqual(8);
    for (const a of leads) expect([a.id, !!eraStyle[a.era ?? '']]).toEqual([a.id, true]);
    for (const id of ['M29', 'M33', 'M37', 'M38', 'M42']) expect([id, !!pkg.presentation!.archetypes[id]]).toEqual([id, true]);
  });

  test("one big screen may carry a change shown on a screen; consoles, wrist screens and holograms never do", () => {
    expect(GENRE.notes).toContain('one big wall screen or the main viewscreen may show it, never a console, wrist screen or hologram');
  });

  test('memes are weighted toward the cast, and every archetype can perform some', () => {
    expect(SO.rules.meme_offer).toBe('weighted');
    const covered = new Set(pkg.memes!.flatMap((m) => m.suits));
    for (const a of guide.archetypes) expect([a.id, covered.has(a.id)]).toEqual([a.id, true]);
  });

  test("staple topics are specific: none matches Tracetoon's footer or its validation notes", () => {
    const footer = 'description drafted from the session logs with Tracetoon. CI results for the final head are not in the session logs. Replace collaborators with fakes or stubs.';
    for (const s of pkg.staples!) expect([s.id, wordMatcher(s.topics).exec(footer)]).toEqual([s.id, undefined]);
  });
});
