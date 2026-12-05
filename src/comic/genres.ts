/**
 * Comic genres: the world a comic is set in, chosen before the joke. Each is a
 * genre many works share, so it can be drawn as a class (a starship captain,
 * a wizard, a hard-boiled detective) without copying any one work. The PR's
 * real moment is then told inside it. Genres rotate: the least recently used
 * are offered first, so a repo's comics don't all land in the same office.
 *
 * Genres are data: built-in ones are the packages in genres/ at the repository
 * root, and users and repos add their own the same way (genre/load.ts). The
 * genre engine in genre/ is the only code that acts on them.
 */
import { createHash } from 'node:crypto';
import { parseCastEntry, type CastPersona } from './casting.ts';
import { cooldownFrom } from './genre/brainstorm.ts';
import { BUILT_IN_GENRES } from './genre/builtins.ts';
import { engineFor } from './genre/engine.ts';
import { genreOption } from './genre/option.ts';
import { MAX_GENRE_CHARS, type Cooldown, type Genre, type GenreOption } from './genre/types.ts';
import type { ComicSummary } from './types.ts';

export { MAX_GENRE_CHARS };
export type { Genre, GenreOption };

export const EVERYDAY = 'everyday';

export const GENRES: Genre[] = BUILT_IN_GENRES;

export const genreById = (id: string | undefined, catalog: Genre[] = GENRES) =>
  id ? catalog.find((g) => g.id === id.trim().toLowerCase()) : undefined;

/** A genre's identity for repeat checks: its id, or the custom phrase lowercased. */
export const genreKey = (g: string) => (genreById(g)?.id ?? g.trim().toLowerCase());

/**
 * Genres to offer, least recently used first. Never-used genres come first in
 * an order shuffled by `seed` (the branch and repo), so different PRs get
 * different suggestions even offline. `everyday` goes last among the unused.
 * Used genres follow, oldest use first.
 */
export function freshGenres(
  recent: string[] = [],
  seed = '',
  catalog: Genre[] = GENRES,
): Genre[] {
  const used = recent.map(genreKey);
  const rank = (g: Genre) =>
    createHash('sha256').update(`${seed}\0${g.id}`).digest().readUInt32BE(0);
  const unused = catalog.filter((g) => !used.includes(g.id)).sort((a, b) =>
    a.id === EVERYDAY ? 1 : b.id === EVERYDAY ? -1 : rank(a) - rank(b),
  );
  const usedOldestFirst = catalog.filter((g) => used.includes(g.id)).sort(
    (a, b) => used.indexOf(b.id) - used.indexOf(a.id),
  );
  return [...unused, ...usedOldestFirst];
}

/** Roster entries written as `role: name — details`, parsed; malformed entries throw. */
export function castRoster(entries: string[]): CastPersona[] {
  return entries.map((e) => {
    const p = parseCastEntry(e);
    if (!p) throw new Error(`bad cast entry: ${e}`);
    return p;
  });
}

/** The genre whose package data a genre uses: itself, or the built-in it extends. */
const family = (g: Genre) => g.extends ?? g.id;

/**
 * The repo's comics as one genre sees them: comics of genres sharing its
 * package data (or naming no genre) as they are, every other genre's comic
 * reduced to its style, so each rotation window still counts the repo's last
 * N comics but only this genre's archetype, scene, setting, staple and meme
 * ids rest.
 */
export function genreHistory(genre: Genre, history: ComicSummary[], catalog: Genre[] = GENRES): ComicSummary[] {
  const mine = family(genre);
  return history.map((c) => {
    if (!c.genre) return c;
    const g = genreById(c.genre, catalog);
    const theirs = g ? family(g) : c.genre.trim().toLowerCase();
    return theirs === mine ? c : { ...(c.style ? { style: c.style } : {}) };
  });
}

/** Each generated-cast genre's rotation state, by genre id, for context.json. */
export function genreCooldowns(history: ComicSummary[], catalog: Genre[] = GENRES): Record<string, Cooldown> {
  return Object.fromEntries(
    catalog.flatMap((g) => {
      const engine = engineFor(g);
      return engine?.guide ? [[g.id, cooldownFrom(genreHistory(g, history, catalog), engine)]] : [];
    }),
  );
}

/**
 * The PR's own words, for matching staple topics: without HTML comments and
 * `<sub>` small print, where Tracetoon's attribution footer ("drafted from the
 * session logs") and notes would otherwise match every PR.
 */
export function prTopicText(text: string): string {
  return text.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<sub>[\s\S]*?<\/sub>/gi, ' ');
}

/** How many recent comics' presets a generated cast avoids. */
const RECENT_PRESETS = 5;

export interface GenreOptionsOpts {
  seed?: string;
  pinned?: string;
  count?: number;
  catalog?: Genre[];
  /** Plain genres: memes of recent comics. */
  recentMemes?: string[];
  /** Plain genres: lead personas of recent comics. */
  recentLeads?: string[];
  /** Generated casts: presets of recent comics (default: this genre's from `history`). */
  recentPresets?: string[];
  /** The repo's comics, newest first: each genre's rotation comes from its own. */
  history?: ComicSummary[];
  /** Rotation state by genre id (context.json `cooldowns`), over `history`. */
  cooldowns?: Record<string, Cooldown>;
  /** One rotation state for every genre (an older context.json's `cooldown`). */
  cooldown?: Cooldown;
  recentLayouts?: string[][];
  recentSettings?: (string | undefined)[];
  prText?: string;
}

function optionFor(g: Genre, opts: GenreOptionsOpts): GenreOption {
  const catalog = opts.catalog ?? GENRES;
  const engine = engineFor(g);
  const mine = opts.history ? genreHistory(g, opts.history, catalog) : undefined;
  const cooldown = engine?.guide ? (opts.cooldowns?.[g.id] ?? opts.cooldown ?? (mine ? cooldownFrom(mine, engine) : undefined)) : undefined;
  return genreOption(g, {
    ...(opts.seed !== undefined ? { seed: opts.seed } : {}),
    recentMemes: opts.recentMemes ?? [],
    recentLeads: opts.recentLeads ?? [],
    recentPresets: opts.recentPresets ?? (mine ?? []).slice(0, RECENT_PRESETS).flatMap((c) => (c.castPreset ? [c.castPreset] : [])),
    ...(cooldown ? { cooldown } : {}),
    recentLayouts: opts.recentLayouts ?? (opts.history ?? []).map((c) => (c.layoutSignature ? [c.layoutSignature] : [])),
    recentSettings: opts.recentSettings ?? (mine ?? []).map((c) => c.setting),
    prText: prTopicText(opts.prText ?? ''),
  });
}

/**
 * What the agent is offered in context.json: the top few fresh genres with
 * their material, or only the repo's pinned genre.
 */
export function genreOptions(recent: string[], opts: GenreOptionsOpts = {}): GenreOption[] {
  if (opts.pinned) {
    const g = genreById(opts.pinned, opts.catalog);
    return [g ? optionFor(g, opts) : { id: opts.pinned, name: opts.pinned, setting: '', archetypes: [], props: [], jokeHooks: [] }];
  }
  return freshGenres(recent, opts.seed, opts.catalog).slice(0, opts.count ?? 3).map((g) => optionFor(g, opts));
}
