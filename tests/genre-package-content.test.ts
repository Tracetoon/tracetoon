/**
 * Every genre package is held to the same content rules, so a new package
 * passes or fails the same checks the shipped ones did: page-facing text never
 * slides into office parody (where the package guards against it), never names
 * a franchise, never leaves a design undecided, and draws tells that read at
 * page size; every archetype can perform some memes; and every style the
 * package assigns is a drawn comic that lints clean.
 */
import { describe, expect, test } from 'bun:test';
import { GENRES } from '../src/comic/genres.ts';
import { engineFor } from '../src/comic/genre/engine.ts';
import { wordMatcher } from '../src/comic/genre/words.ts';
import { pagePrompt, promptLint } from '../src/comic/providers.ts';
import { FRANCHISE_NAMES, OPEN_CHOICE } from '../src/comic/script.ts';
import { styleById } from '../src/comic/styles.ts';
import { pageScript } from './pageScript.ts';

// Round 23 found faint, tiny and fine tells missing from the drawn page.
const TOO_SMALL = /\b(fine|faint\w*|delicate|subtle\w*|port|pooling|palm-sized companion|seams circle)\b/i;

/**
 * Packages written before these shared rules, and the checks they are excused
 * from until their text is revised. anime-fantasy's drawn descriptions still
 * offer alternatives ("a staff or a wand"), a few office words and four
 * archetypes no meme suits. New packages get no exemptions.
 */
const GRANDFATHERED: Record<string, readonly ('office' | 'decided-design' | 'memes')[]> = {
  'anime-fantasy': ['office', 'decided-design', 'memes'],
};

const packages = GENRES.filter((g) => g.package?.archetypes);

describe('genre package content rules', () => {
  test('every built-in package is covered, and only old packages are excused', () => {
    expect(packages.map((g) => g.id)).toEqual(expect.arrayContaining(['space-opera', 'anime-fantasy', 'anime-scifi']));
    expect(Object.keys(GRANDFATHERED)).toEqual(['anime-fantasy']);
  });

  for (const genre of packages) {
    const pkg = genre.package!;
    const engine = engineFor(genre)!;
    const retired = new Set(engine.rules.retired_archetypes ?? []);
    const excused = GRANDFATHERED[genre.id] ?? [];
    const live = pkg.archetypes!.archetypes.filter((a) => !retired.has(a.id));
    const pageText = (a: (typeof live)[number]): [string, string][] => {
      const p = pkg.presentation?.archetypes[a.id];
      return [
        ['title', a.title],
        ['core', p?.core ?? a.core],
        ['look', p?.look ?? a.look],
        ['engine', a.engine],
        ['kit', a.kit],
        ...(p?.variants ?? a.variants).map((v, i): [string, string] => [`variants[${i}]`, v]),
      ];
    };

    describe(genre.id, () => {
      test('no office parody in page-facing text, where the package guards against it', () => {
        const guard = pkg.settings?.officeParody;
        if (!guard || excused.includes('office')) return;
        const jokes = wordMatcher(guard.jokes);
        // A starship bridge or a mech cockpit has consoles; they are not an office.
        const places = wordMatcher(guard.places.filter((w) => !w.startsWith('console')));
        for (const a of live)
          for (const [field, t] of pageText(a)) expect([a.id, field, jokes.exec(t) ?? places.exec(t)]).toEqual([a.id, field, undefined]);
        for (const m of pkg.memes ?? []) for (const t of [m.name, m.allusion, ...(m.cues ?? [])]) expect([m.id, jokes.exec(t) ?? places.exec(t)]).toEqual([m.id, undefined]);
      });

      test('no franchise names in page-facing text', () => {
        for (const a of live) for (const [field, t] of pageText(a)) expect([a.id, field, FRANCHISE_NAMES.exec(t)?.[0]]).toEqual([a.id, field, undefined]);
      });

      test('every drawn body is one decided design with tells that read at page size', () => {
        if (excused.includes('decided-design')) return;
        for (const [id, p] of Object.entries(pkg.presentation?.archetypes ?? {})) {
          if (retired.has(id)) continue;
          for (const t of [p.presentation, p.look ?? '', p.core ?? '', ...(p.variants ?? [])]) expect([id, OPEN_CHOICE.exec(t)?.[0]]).toEqual([id, undefined]);
          expect([id, TOO_SMALL.exec(p.presentation)?.[0]]).toEqual([id, undefined]);
        }
      });

      test('every archetype can perform some memes', () => {
        if (!pkg.memes?.length || excused.includes('memes')) return;
        const covered = new Set(pkg.memes.flatMap((m) => m.suits));
        for (const a of live) expect([a.id, covered.has(a.id)]).toEqual([a.id, true]);
      });

      test('every assigned style is a drawn comic that lints clean', () => {
        const styles = [...Object.values(engine.rules.style_by_era ?? {}), ...Object.keys(genre.styleMix ?? {})];
        if (genre.status === 'ready') expect(styles.length).toBeGreaterThan(0);
        for (const style of new Set(styles)) {
          expect([style, !!styleById(style)]).toEqual([style, true]);
          const prompt = pagePrompt(pageScript({ style }));
          expect([style, prompt.includes('It must look like a drawn comic')]).toEqual([style, true]);
          expect([style, promptLint(prompt)]).toEqual([style, []]);
        }
      });
    });
  }
});
