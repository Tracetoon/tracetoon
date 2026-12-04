/**
 * The isekai tests' vocabulary, bound to the anime-fantasy package through the
 * shared genre engine. The isekai code once lived in src/comic/isekai/; it is
 * now data in genres/anime-fantasy/ run by src/comic/genre/, and these names
 * let the original tests (and their parity fixtures) check the engine
 * unchanged.
 */
import { genreById } from '../src/comic/genres.ts';
import { cooldownFrom as engineCooldownFrom, castPitch as engineCastPitch, drawPitches as engineDrawPitches, memeChoices as engineMemeChoices } from '../src/comic/genre/brainstorm.ts';
import { generateCast as engineGenerateCast, generatedCast, makeMember as engineMakeMember, presetPick as enginePresetPick, validateCast as engineValidateCast, type Cast, type Member } from '../src/comic/genre/cast.ts';
import { engineFor, type Engine } from '../src/comic/genre/engine.ts';
import { bodyNote as engineBodyNote, presentationOf as enginePresentationOf } from '../src/comic/genre/presentation.ts';
import { matchContext as engineMatchContext, suggest as engineSuggest } from '../src/comic/genre/scenes.ts';
import { settingPick as engineSettingPick } from '../src/comic/genre/settings.ts';
import { tropeOffer as engineTropeOffer } from '../src/comic/genre/tropes.ts';
import { wordMatcher } from '../src/comic/genre/words.ts';
import type { ComicSummary } from '../src/comic/types.ts';
import type { Cooldown, GeneratedCast, Pitch, Preset, Scene, Staple, TropeMeme } from '../src/comic/genre/types.ts';

export type { Cast, Member, Preset };
export type { Presentation } from '../src/comic/genre/types.ts';
export { IDEAS, SHORTLIST, MEME_LIST_SIZE, PITCHES, gagJudgePrompt, gagProblems, pickGag, scoreProblems, recoveredAnchor } from '../src/comic/genre/brainstorm.ts';
export { TROPE_OFFER, TROPE_STAPLES } from '../src/comic/genre/tropes.ts';
export type { Idea, GagAnchor, GagJudging, GagsFile } from '../src/comic/genre/types.ts';

export const GENRE = genreById('anime-fantasy')!;
export const AF: Engine = engineFor(GENRE)!;
export const ISEKAI = AF.guide!;
export const ARCHETYPES = AF.archetypes;
export const PRESET_WEIGHTS = AF.presetWeights;
export const RETIRED_ARCHETYPES = AF.retired;
export const RETIRED_PRESETS = AF.retiredPresets;
export const COOLDOWN = AF.cooldowns;
export const SETTING_COOLDOWN = AF.cooldowns.settings;
export const SETTINGS = AF.settings;
export const STAPLES: Staple[] = AF.staples;
export const ANIME_MEMES: TropeMeme[] = AF.memes;
export const ISEKAI_MEMES: Scene[] = AF.scenes;
export const PREMISES = AF.premises;
export const PRESENTATIONS = GENRE.package!.presentation!.archetypes;
export const UNOFFERED_STAPLES = new Set(AF.staples.filter((s) => s.offered === false).map((s) => s.id));

/** A word list behaving like the regex it replaced (`exec` returns a match array). */
const asRegex = (words: string[] | undefined) => {
  const m = wordMatcher(words);
  return { test: (t: string) => m.test(t), exec: (t: string) => { const hit = m.exec(t); return hit ? [hit] : null; } };
};
export const OFFICE_PLACE = asRegex(GENRE.package!.settings!.officeParody!.places);
export const OFFICE_JOKE = asRegex(GENRE.package!.settings!.officeParody!.jokes);
export const SPECIES_WORDS = asRegex(GENRE.package!.presentation!.speciesWords);
export const STAPLE_TOPICS = Object.fromEntries(AF.staples.filter((s) => s.topics?.length).map((s) => [s.id, asRegex(s.topics)]));

export const generateCast = (preset: string, seed: string) => engineGenerateCast(AF, preset, seed);
export const validateCast = (cast: Cast, presetOverride?: Partial<Preset>) => engineValidateCast(AF, cast, presetOverride);
export const makeMember = (id: string, role: string, _config?: unknown, mainId?: string, presetName?: string) => engineMakeMember(AF, id, role, mainId, presetName);
export const presetPick = (seed: string, recent: string[] = []) => enginePresetPick(AF, seed, recent);
export const isekaiCast = (seed: string, recentPresets: string[] = []): GeneratedCast => generatedCast(AF, seed, recentPresets);
export const matchContext = (ids: string[], worldRules: string[] = []) => engineMatchContext(AF, ids, worldRules);
export { selectorMatches } from '../src/comic/genre/scenes.ts';
export const suggest = (context: ReturnType<typeof matchContext>, joke = '', opts: Parameters<typeof engineSuggest>[3] = {}) => engineSuggest(AF, context, joke, opts);
export const settingPick = (seed: string, recent: (string | undefined)[] = [], exclude: string[] = []) => engineSettingPick(AF, seed, recent, exclude);
export const presentationOf = (archetype: string | undefined) => enginePresentationOf(AF, archetype);
export const bodyNote = (archetype: string | undefined) => engineBodyNote(AF, archetype);
export const cooldownFrom = (history: ComicSummary[] = []) => engineCooldownFrom(history, AF);
export const tropeOffer = (castTitles: string[], seed: string, cooldown?: Cooldown, prText = '', staples?: Staple[], memes?: TropeMeme[]) =>
  engineTropeOffer(AF, castTitles, seed, cooldown, prText, { ...(staples ? { staples } : {}), ...(memes ? { memes } : {}) });
export const castPitch = (entry: Scene, cast: GeneratedCast, resting?: Set<string>): Pitch | undefined => engineCastPitch(AF, entry, cast, resting);
export const drawPitches = (cast: GeneratedCast, seed: string, cooldown?: Cooldown, pool?: Scene[]) => engineDrawPitches(AF, cast, seed, cooldown, pool);
export const memeChoices = (pitches: Pitch[], seed: string, cooldown?: Cooldown, list?: TropeMeme[]) => engineMemeChoices(AF, pitches, seed, cooldown, list);
