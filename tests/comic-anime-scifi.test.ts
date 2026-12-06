import { describe, expect, test } from 'bun:test';
import { genreById, genreOptions } from '../src/comic/genres.ts';
import { engineFor } from '../src/comic/genre/engine.ts';
import { wordMatcher } from '../src/comic/genre/words.ts';
import { pagePrompt, promptLint } from '../src/comic/providers.ts';
import { OPEN_CHOICE } from '../src/comic/script.ts';
import { styleById } from '../src/comic/styles.ts';
import { pageScript } from './pageScript.ts';

const GENRE = genreById('anime-scifi')!;
const AS = engineFor(GENRE)!;
const pkg = GENRE.package!;
const guide = pkg.archetypes!;
const eraStyle = AS.rules.style_by_era!;

describe('anime sci-fi: a full package for anime science fiction and mecha', () => {
  test('a full package with an archetype guide, ready: it takes turns and replaces the one-file mecha genre', () => {
    for (const part of ['archetypes', 'casting', 'presentation', 'memes', 'staples', 'settings'] as const) expect([part, !!pkg[part]]).toEqual([part, true]);
    expect(guide.archetypes.length).toBeGreaterThanOrEqual(100);
    expect(GENRE.status).toBe('ready');
    expect(GENRE.replaces).toEqual(['mecha', 'kaiju']);
    expect(genreById('mecha')?.id).toBe('anime-scifi');
    expect(genreOptions([], { pinned: 'mecha' })[0]!.id).toBe('anime-scifi');
  });

  test("the lead's era picks that era's anime style, and every lead's era has one", () => {
    const options = Array.from({ length: 150 }, (_, i) => genreOptions([], { pinned: 'anime-scifi', seed: `as-${i}` })[0]!);
    for (const o of options) expect(o.assignedStyle).toBe(eraStyle[AS.archetypes[o.generatedCast!.lead.archetype]!.era!]);
    expect(new Set(options.map((o) => o.assignedStyle))).toEqual(new Set(Object.values(eraStyle)));
    for (const a of guide.archetypes.filter((x) => x.category === 'main')) expect([a.id, !!eraStyle[a.era ?? '']]).toEqual([a.id, true]);
  });

  test('the era styles are drawn comics that lint clean, with no film, photo or painting words', () => {
    const notComic = /cinematic|film|photo|bokeh|depth of field|skin texture|painterly|painted|concept art|matte painting|movie poster|render/i;
    for (const style of Object.values(eraStyle)) {
      expect([style, !!styleById(style)]).toEqual([style, true]);
      expect([style, notComic.exec(styleById(style)!.prompt)?.[0]]).toEqual([style, undefined]);
      const prompt = pagePrompt(pageScript({ style }));
      expect([style, prompt.includes('It must look like a drawn comic')]).toEqual([style, true]);
      expect([style, promptLint(prompt)]).toEqual([style, []]);
    }
  });

  test('mecha are cast like characters: nods to classic design families, never one show’s exact machine', () => {
    expect(GENRE.notes).toContain('Mecha are cast like characters');
    expect(GENRE.notes).toContain("never one show's exact machine, name, emblem or complete color scheme");
    const units = guide.archetypes.filter((a) => a.functions?.includes('mecha'));
    expect(units.length).toBeGreaterThanOrEqual(30);
    for (const u of units) {
      const p = pkg.presentation!.archetypes[u.id];
      expect([u.id, !!p, (p?.notOnPage ?? []).length > 0]).toEqual([u.id, true, true]);
    }
    // Presets built around a machine always cast one; the crossover preset can cast two lineages.
    for (const preset of ['mech_squad', 'combining_team', 'super_robot_crossover'])
      expect([preset, guide.presets[preset]!.required_functions]).toEqual([preset, expect.arrayContaining(['mecha'])]);
    const squads = Array.from({ length: 40 }, (_, i) => genreOptions([], { pinned: 'anime-scifi', seed: `mecha-${i}` })[0]!);
    const withMecha = squads.filter((o) => [o.generatedCast!.lead, ...o.generatedCast!.companions, ...o.generatedCast!.contacts].some((m) => m.archetype.startsWith('U')));
    expect(withMecha.length).toBeGreaterThan(10);
  });

  test("the cast matches the lead's era, so the era's look fits every character and machine on the page", () => {
    expect(AS.rules.match_lead_era).toBe(true);
    let members = 0, same = 0, machines = 0, machinesSame = 0;
    for (let i = 0; i < 200; i++) {
      const cast = genreOptions([], { pinned: 'anime-scifi', seed: `era-${i}` })[0]!.generatedCast!;
      const era = AS.archetypes[cast.lead.archetype]!.era;
      for (const m of [...cast.companions, ...cast.contacts]) {
        const mine = AS.archetypes[m.archetype]!.era;
        members++; if (mine === era) same++;
        if (m.archetype.startsWith('U')) { machines++; if (mine === era) machinesSame++; }
      }
    }
    expect(same / members).toBeGreaterThan(0.85);
    expect(machinesSame / machines).toBeGreaterThan(0.95);
  });

  test('no office parody in page-facing text, no open choices in a body, and tells that read at page size', () => {
    const jokes = wordMatcher(pkg.settings!.officeParody!.jokes);
    const places = wordMatcher(pkg.settings!.officeParody!.places.filter((w: string) => !w.startsWith('console')));
    for (const a of guide.archetypes) {
      const p = pkg.presentation!.archetypes[a.id];
      for (const t of [a.title, p?.core ?? a.core, p?.look ?? a.look, a.engine, a.kit, ...(p?.variants ?? a.variants)])
        expect([a.id, jokes.exec(t) ?? places.exec(t)]).toEqual([a.id, undefined]);
    }
    // Memes and staples steer the comic author, so they stay out of the office too.
    for (const m of pkg.memes!) for (const t of [m.name, m.allusion, ...(m.cues ?? [])]) expect([m.id, jokes.exec(t) ?? places.exec(t)]).toEqual([m.id, undefined]);
    for (const st of pkg.staples ?? []) for (const t of [st.name, st.what, ...(st.cues ?? []), ...(st.jokeHandles ?? [])]) expect([st.id, jokes.exec(t) ?? places.exec(t)]).toEqual([st.id, undefined]);
    const tooSmall = /\b(fine|faint\w*|delicate|subtle\w*|port|pooling|palm-sized)\b/i;
    for (const [id, p] of Object.entries(pkg.presentation!.archetypes)) {
      for (const t of [p.presentation, p.look ?? '', p.core ?? '', ...(p.variants ?? [])]) expect([id, OPEN_CHOICE.exec(t)?.[0]]).toEqual([id, undefined]);
      expect([id, tooSmall.exec(p.presentation)?.[0]]).toEqual([id, undefined]);
    }
  });

  test('every archetype can perform some memes, and memes are anchored on documented sources', () => {
    const covered = new Set(pkg.memes!.flatMap((m) => m.suits));
    for (const a of guide.archetypes) expect([a.id, covered.has(a.id)]).toEqual([a.id, true]);
    for (const m of pkg.memes!) expect([m.id, !!m.evidence?.url]).toEqual([m.id, true]);
  });
});
