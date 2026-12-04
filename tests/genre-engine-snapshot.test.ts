/**
 * The genre engine and the data-only packages behave exactly as the isekai
 * code did: the same inputs give the same genre options, cooldowns, check
 * problems, image prompts and brainstorm picks (tests/genreSnapshot.ts).
 */
import { describe, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import snapshot from './fixtures/genre-engine-snapshot.json' with { type: 'json' };
import { gagJudgePrompt, gagProblems, pickGag, scoreProblems } from '../src/comic/genre/brainstorm.ts';
import { parseGenreFile } from '../src/comic/genre/load.ts';
import { GENRES, genreOptions } from '../src/comic/genres.ts';
import { negativeFor, pagePrompt } from '../src/comic/providers.ts';
import { checkScript } from '../src/comic/script.ts';
import type { ComicScript, ComicSummary } from '../src/comic/types.ts';
import { cooldownFrom, PRESENTATIONS } from './isekaiEngine.ts';
import { digest, recordedGenre, recordedOption } from './genreSnapshot.ts';
import { pageScript } from './pageScript.ts';

const variant = (id: string, extra: string) =>
  parseGenreFile(
    `---\nid: ${id}\nname: Isekai ${id}\nsetting: an original sword-and-sorcery other world\narchetypes:\n  - isekai cast\nprops:\n  - floating status window\n  - guild quest board\nstyles:\n  - anime-fantasy\nextends: anime-fantasy\n${extra}---\nNotes for ${id}.\n`,
  ).genre!;
const variants = {
  'isekai-brainstorm': variant('isekai-brainstorm', 'brainstorm: on\n'),
  'isekai-choose': variant('isekai-choose', 'brainstorm: off\nsettings: choose\n'),
  'isekai-free': variant('isekai-free', 'brainstorm: off\nsettings: free\n'),
  'isekai-notropes': variant('isekai-notropes', 'brainstorm: off\ntropes: off\n'),
};
const catalog = [...GENRES, ...Object.values(variants)];

const af = (x: Record<string, unknown>) => ({ style: 'anime-fantasy', genre: 'anime-fantasy', panelCount: 4, ...x });
const histories: Record<string, ComicSummary[]> = {
  empty: [],
  isekai: [
    af({ castPreset: 'standard_adventure', setting: 'dungeon', archetypes: ['M01', 'P01', 'P06'], lead: 'M01', meme: 'core-001', pitch: 'AF-M01-01', layoutSignature: 'rows:1-2' }),
    af({ castPreset: 'survival', setting: 'forest', archetypes: ['M02', 'P29'], lead: 'M02', meme: 'hero-summoning-ceremony', layoutSignature: 'rows:2-2' }),
    af({ castPreset: 'guild_ensemble', setting: 'tavern', archetypes: ['M06', 'P16', 'N01'], lead: 'M06', meme: 'status-window' }),
    af({ castPreset: 'disaster_comedy', setting: 'road', archetypes: ['M09', 'P05'], lead: 'M09' }),
  ],
  mixed: [
    { style: 'space-opera', genre: 'space-opera', panelCount: 4, lead: 'farm-boy-who-dreams-of-the-stars', layoutSignature: 'rows:1-3' },
    af({ castPreset: 'cozy_familiars', setting: 'village', archetypes: ['M15', 'P29', 'N05'], lead: 'M15', meme: 'core-002' }),
    { style: 'noir', genre: 'noir-detective', panelCount: 3 },
    af({ castPreset: 'standard_adventure', setting: 'castle', archetypes: ['M04', 'P02'], lead: 'M04', meme: 'slow-life' }),
    { style: 'webcomic', genre: 'everyday', panelCount: 4 },
  ] as ComicSummary[],
};
const prTexts = ['', 'Add a benchmark dashboard for test performance\nscripts bench report', 'Fix installer crash on Windows during first-run setup'];

function rebuild() {
  const options: Record<string, unknown> = {};
  for (const id of ['anime-fantasy', ...Object.keys(variants)])
    for (let i = 0; i < (id === 'anime-fantasy' ? 30 : 10); i++)
      for (const [h, history] of Object.entries(histories))
        for (const [t, prText] of prTexts.entries())
          options[`${id}|s${i}|${h}|${t}`] = genreOptions([], { pinned: id, seed: `seed-${i}`, catalog, history, prText, recentPresets: [] })[0];
  for (let i = 0; i < 30; i++)
    for (const [h, history] of Object.entries(histories))
      options[`space-opera|s${i}|${h}`] = genreOptions([], {
        pinned: 'space-opera', seed: `seed-${i}`, catalog, history,
        recentMemes: history.flatMap((c) => (c.meme ? [c.meme] : [])),
        recentLeads: history.flatMap((c) => (c.lead ? [c.lead] : [])),
      })[0];
  // The recorded calls passed no recent presets (digest passed them separately).
  for (let i = 0; i < 20; i++) options[`unpinned|s${i}`] = genreOptions(['space-opera', 'heist'], { seed: `seed-${i}`, catalog: GENRES, history: histories.mixed, recentPresets: [] });

  const cooldowns = Object.fromEntries(Object.entries(histories).map(([h, history]) => [h, cooldownFrom(history)]));

  const checks: Record<string, unknown> = {};
  const prompts: Record<string, unknown> = {};
  const presented = Object.keys(PRESENTATIONS);
  for (const id of ['anime-fantasy', 'isekai-choose', 'isekai-free'])
    for (let i = 0; i < 6; i++) {
      const option = genreOptions([], { pinned: id, seed: `check-${i}`, catalog, history: histories.isekai, recentPresets: [] })[0]!;
      const cast = option.generatedCast!;
      const setting = option.assignedSetting ?? option.settingOffer?.[0];
      const s = pageScript() as ComicScript;
      const base = {
        ...s,
        genre: id,
        castPreset: cast.preset.id,
        place: setting ? `${setting.examples[0]} in ${setting.label}` : 'a mossy clearing in the forest',
        ...(setting ? { setting: setting.id } : {}),
        characters: [
          { name: 'Ari', description: 'A lean young man with short black hair, a plain gray travel coat and a cheap phone in one hand.', archetype: cast.lead.archetype },
          { name: 'Vell', description: 'A tall woman in green forest leathers with a long silver braid and a measuring cord.', archetype: cast.companions[0]!.archetype },
        ],
        lead: { persona: cast.lead.archetype, name: 'Ari' },
        anchor: { change: 'The preview path becomes a link.', terms: ['preview.html'], mapping: [{ visual: 'the glowing sign', technical: 'the preview link' }] },
        panels: s.panels.map((p, k) => ({ ...p, background: k === 0 ? 'detailed' : 'soft', characters: [{ name: 'Ari', position: 'left' }, { name: 'Vell', position: 'right' }] })),
      } as ComicScript;
      const variantsOf: Record<string, unknown> = {
        good: base,
        offCast: { ...base, characters: [...base.characters, { name: 'X', description: 'd', archetype: 'P99' }] },
        openChoice: { ...base, characters: [{ ...base.characters[0]!, description: 'Wears a school jacket or a travel coat.' }, base.characters[1]] },
        species: { ...base, characters: [base.characters[0], { name: 'Vell', description: 'A catfolk scout with a lizardman friend.', archetype: presented[i % presented.length] }] },
        officePlace: { ...base, place: "the guild hall's quest counter" },
        offSetting: { ...base, place: 'a quiet spot somewhere' },
        badSetting: { ...base, setting: 'nowhere' },
        officeJoke: { ...base, panels: base.panels.map((p, k) => (k === 0 ? { ...p, dialogue: [{ speaker: 'Ari', text: 'Fill out the paperwork in triplicate first.' }] } : p)) },
        noLead: { ...base, characters: [base.characters[1]], lead: undefined },
        badPreset: { ...base, castPreset: 'nope' },
      };
      // The recorded checks ran without the genre catalog: a variant genre was a custom phrase to the genre rules.
      for (const [k, script] of Object.entries(variantsOf)) {
        const genres = id === 'anime-fantasy' ? GENRES : [...GENRES.filter((g) => g.id !== id), { ...catalog.find((g) => g.id === id)!, id }];
        checks[`${id}|${i}|${k}`] = checkScript(script as ComicScript, { genreOptions: [option], genres });
      }
      if (id !== 'anime-fantasy') continue;
      const shown = { ...base, characters: presented.slice(i * 3, i * 3 + 3).map((a, k) => ({ name: `N${k}`, description: `Character ${k} with a decided design.`, archetype: a })) } as ComicScript;
      prompts[`${id}|${i}`] = { page: pagePrompt(base), negative: negativeFor(shown), shownPage: pagePrompt({ ...shown, panels: base.panels.map((p) => ({ ...p, characters: [{ name: 'N0', position: 'left' as const }] })) }) };
    }

  const gags: Record<string, unknown> = {};
  for (let i = 0; i < 4; i++) {
    const option = genreOptions([], { pinned: 'isekai-brainstorm', seed: `gag-${i}`, catalog, history: histories.isekai, prText: prTexts[1], recentPresets: [] })[0]!;
    const ideas = Array.from({ length: 20 }, (_, k) => ({
      id: `i${k}`,
      idea: `Idea ${k}: the party meets the benchmark dashboard and it ends on a payoff ${k}.`,
      shows: `the status window letters "benchmark" (${k})`,
      prLink: 'the new benchmark dashboard',
      ...(k % 5 === 0 && option.pitches?.[0] ? { spark: option.pitches[0].id } : {}),
      ...(k % 7 === 0 && option.memeList?.[0] ? { meme: option.memeList[0].id, memeUse: 'as a cameo' } : {}),
    }));
    const file = { anchor: { change: 'Adds a benchmark dashboard.', terms: ['benchmark'] }, ideas };
    const judging = { ideas: ideas.map((g, k) => ({ id: g.id, recovered: k % 3 ? 'It shows the benchmark dashboard.' : 'unclear' })), shortlist: ['i3', 'i1', 'i4', 'i2', 'i5'] };
    gags[`gag-${i}`] = {
      problems: gagProblems(file, option.pitches!, option.memeList!, prTexts[1]),
      badProblems: gagProblems({ anchor: { change: '', terms: ['nope'] }, ideas: ideas.slice(0, 3).map((g) => ({ ...g, spark: 'x', meme: 'y' })) }, option.pitches!, option.memeList!, prTexts[1]),
      judge: gagJudgePrompt({ description: 'Adds a benchmark dashboard.', title: 'Bench', ideas, pitches: option.pitches!, memes: option.memeList!, out: 'judging.json', audience: option.audience! }),
      score: scoreProblems(judging, ideas),
      pick: pickGag(file, judging, option.pitches!),
    };
  }

  return {
    genres: Object.fromEntries(GENRES.map((g) => [g.id, digest(recordedGenre(g as unknown as Record<string, unknown>))])),
    options: Object.fromEntries(Object.entries(options).map(([k, v]) => [k, digest(Array.isArray(v) ? v.map(recordedOption) : recordedOption(v))])),
    cooldowns: Object.fromEntries(Object.entries(cooldowns).map(([k, v]) => [k, digest(v)])),
    checks: Object.fromEntries(Object.entries(checks).map(([k, v]) => [k, digest(v)])),
    prompts: Object.fromEntries(Object.entries(prompts).map(([k, v]) => [k, digest(v)])),
    gags: Object.fromEntries(Object.entries(gags).map(([k, v]) => [k, digest(v)])),
  };
}

describe('the genre engine matches the isekai code it replaced', () => {
  const now = rebuild();
  if (process.env.UPDATE_SNAPSHOT === '1')
    writeFileSync(join(import.meta.dir, 'fixtures/genre-engine-snapshot.json'), JSON.stringify({ note: snapshot.note, ...now }, null, 1) + '\n');
  const recorded = snapshot as unknown as Record<string, Record<string, string>>;
  for (const part of ['genres', 'options', 'cooldowns', 'checks', 'prompts', 'gags'] as const)
    test(`${part}: every recorded output is reproduced`, () => {
      const want = recorded[part]!;
      const have = now[part];
      expect(Object.keys(have).sort()).toEqual(Object.keys(want).sort());
      const differ = Object.keys(want).filter((k) => have[k] !== want[k]);
      expect(differ).toEqual([]);
    });
});
