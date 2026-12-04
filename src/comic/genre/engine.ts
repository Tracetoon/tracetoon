/**
 * A genre package compiled for use: lookups, word matchers and rotation windows,
 * built once per package. Every engine module (cast, settings, tropes, scenes,
 * presentation, checks) takes an Engine, so isekai, space opera and every user
 * genre run the same code on their own data.
 */
import type { Archetype, ArchetypeGuide, CastingRules, Cooldowns, Genre, GenrePackage, Presentation, Scene, ScenePremises, Setting, Staple, TropeMeme } from './types.ts';
import { wordMatcher, type WordMatcher } from './words.ts';

/** Rotation windows when a package sets none. */
export const DEFAULT_COOLDOWNS: Cooldowns = { scenes: 10, characters: 3, memes: 100, leads: 10, staples: 10, settings: 3, presets: 2 };
/** The longest window a package may set (the PR history Tracetoon reads covers it). */
export const MAX_COOLDOWN = 100;
export const DEFAULT_ON_PAGE = { companions: 2, contacts: 1 };

export interface CompiledSetting extends Setting {
  matcher: WordMatcher;
}

export interface Engine {
  /** The genre id. */
  id: string;
  /** Seed prefix for this genre's host picks. */
  ns: string;
  guide?: ArchetypeGuide;
  rules: CastingRules;
  archetypes: Record<string, Archetype>;
  retired: Set<string>;
  retiredPresets: Set<string>;
  /** Weights of the presets a comic can be cast from (retired ones left out). */
  presetWeights: Record<string, number>;
  onPage: { companions: number; contacts: number };
  cooldowns: Cooldowns;
  settings: CompiledSetting[];
  officePlace?: WordMatcher;
  officeJoke?: WordMatcher;
  staples: Staple[];
  stapleIds: Set<string>;
  stapleTopics: Map<string, WordMatcher>;
  memes: TropeMeme[];
  presentation: Record<string, Presentation>;
  bases: Record<string, { bodyNote?: string; flagSpeciesWords?: boolean }>;
  speciesWords: WordMatcher;
  scenes: Scene[];
  premises: ScenePremises;
}

const cache = new WeakMap<GenrePackage, Map<string, Engine>>();

/** The engine for a genre's package, or undefined for a genre without one. */
export function engineFor(genre: Pick<Genre, 'id' | 'package'> | undefined): Engine | undefined {
  const pkg = genre?.package;
  if (!pkg) return undefined;
  let byId = cache.get(pkg);
  if (!byId) cache.set(pkg, (byId = new Map()));
  let engine = byId.get(genre.id);
  if (!engine) byId.set(genre.id, (engine = compile(genre.id, pkg)));
  return engine;
}

function compile(id: string, pkg: GenrePackage): Engine {
  const rules = pkg.casting ?? {};
  const guide = pkg.archetypes;
  const archetypes: Record<string, Archetype> = Object.fromEntries((guide?.archetypes ?? []).map((a) => [a.id, a]));
  const retired = new Set(rules.retired_archetypes ?? []);
  const presets = guide?.presets ?? {};
  const retiredPresets = new Set(
    Object.entries(presets)
      // A preset no castable archetype can lead (none at all, or only retired ones) retires.
      .filter(([, p]) => p.main_pool.every((a) => retired.has(a)))
      .map(([name]) => name),
  );
  const presetWeights = Object.fromEntries(
    Object.keys(presets)
      .filter((p) => !retiredPresets.has(p))
      .map((p) => [p, rules.preset_weights?.[p] ?? 1]),
  );
  const staples = pkg.staples ?? [];
  const office = pkg.settings?.officeParody;
  return {
    id,
    ns: rules.seed_namespace ?? id,
    ...(guide ? { guide } : {}),
    rules,
    archetypes,
    retired,
    retiredPresets,
    presetWeights,
    onPage: rules.on_page ?? DEFAULT_ON_PAGE,
    cooldowns: { ...DEFAULT_COOLDOWNS, ...(rules.cooldowns ?? {}) },
    settings: (pkg.settings?.settings ?? []).map((s) => ({ ...s, matcher: wordMatcher(s.words) })),
    ...(office ? { officePlace: wordMatcher(office.places), officeJoke: wordMatcher(office.jokes) } : {}),
    staples,
    stapleIds: new Set(staples.map((s) => s.id)),
    stapleTopics: new Map(staples.filter((s) => s.topics?.length).map((s) => [s.id, wordMatcher(s.topics)])),
    memes: pkg.memes ?? [],
    presentation: pkg.presentation?.archetypes ?? {},
    bases: pkg.presentation?.bases ?? {},
    speciesWords: wordMatcher(pkg.presentation?.speciesWords),
    scenes: pkg.scenes ?? [],
    premises: pkg.premises ?? {},
  };
}

