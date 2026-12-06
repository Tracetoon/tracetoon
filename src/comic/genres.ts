/**
 * Comic genres: the world a comic is set in, chosen before the joke. Each is a
 * genre many works share, so it can be drawn as a class (a starship captain,
 * a wizard, a hard-boiled detective) without copying any one work. The PR's
 * real moment is then told inside it. Genres take turns: each comic is
 * assigned the genre the repo used longest ago, so every finished genre comes
 * round equally often. Built-in genres still awaiting conversion to a full
 * package (status backlog) never come round, but a repo can pin one.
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

export const GENRES: Genre[] = BUILT_IN_GENRES;

/** A genre by id, or by an id it replaced (manifest `replaces`). */
export const genreById = (id: string | undefined, catalog: Genre[] = GENRES) => {
  const key = id?.trim().toLowerCase();
  return key ? (catalog.find((g) => g.id === key) ?? catalog.find((g) => g.replaces?.includes(key))) : undefined;
};

/** A genre's identity for history and checks: its id, or the custom phrase lowercased. */
export const genreKey = (g: string, catalog: Genre[] = GENRES) => (genreById(g, catalog)?.id ?? g.trim().toLowerCase());

/** Whether a genre takes turns in the rotation: everything but a built-in awaiting conversion. */
export const inRotation = (g: Genre) => g.status !== 'backlog';

/**
 * The genres that take turns here: every genre in rotation, or only the ids
 * `allowed` lists (config `genres`; listing a backlog genre opts into it).
 * A list that names no genre here falls back to the full rotation.
 */
export function rotationGenres(catalog: Genre[] = GENRES, allowed: string[] = []): Genre[] {
  const listed = allowed.length ? catalog.filter((g) => allowed.some((a) => genreKey(a, catalog) === g.id)) : [];
  if (listed.length) return listed;
  const turns = catalog.filter(inRotation);
  return turns.length ? turns : catalog;
}

/**
 * The rotation, next genre first: genres the repo never used come first, in
 * an order shuffled by `seed` (the branch and repo) so offline PRs spread
 * evenly; then the rest, by how long ago each was used times its `weight`.
 * With equal weights, assigning the first each time is a strict round-robin,
 * and a newly added genre goes next; a genre of weight 0.5 waits about twice
 * as long for its turn (close to half the turns once several genres rotate). `used` holds the genres of the repo's comics, newest
 * first.
 */
export function freshGenres(
  used: string[] = [],
  seed = '',
  catalog: Genre[] = GENRES,
  allowed: string[] = [],
): Genre[] {
  const keys = used.map((g) => genreKey(g, catalog));
  const rank = (g: Genre) =>
    createHash('sha256').update(`${seed}\0${g.id}`).digest().readUInt32BE(0);
  const turns = rotationGenres(catalog, allowed);
  const weight = (g: Genre) => g.weight ?? 1;
  const unused = turns.filter((g) => !keys.includes(g.id)).sort((a, b) => weight(b) - weight(a) || rank(a) - rank(b));
  // How overdue each genre is: comics since its last use, scaled by its weight.
  const due = (g: Genre) => (keys.indexOf(g.id) + 1) * weight(g);
  const usedMostDueFirst = turns.filter((g) => keys.includes(g.id)).sort(
    (a, b) => due(b) - due(a) || keys.indexOf(b.id) - keys.indexOf(a.id),
  );
  return [...unused, ...usedMostDueFirst];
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
  catalog?: Genre[];
  /** Config `genres`: the ids that take turns here (default: every genre in rotation). */
  allowed?: string[];
  /** The genre this PR's comic already has: a refreshed PR keeps it while it still takes turns. */
  keep?: string;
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
 * This comic's genre, with its material, as context.json's one-entry
 * `genreOptions`: the repo's pinned genre, else the PR's existing genre on a
 * refresh, else the next genre in the rotation. `recent` holds the genres of
 * the repo's comics, newest first; `history`, when given, is used instead.
 */
export function genreOptions(recent: string[], opts: GenreOptionsOpts = {}): GenreOption[] {
  const catalog = opts.catalog ?? GENRES;
  if (opts.pinned) {
    const g = genreById(opts.pinned, catalog);
    return [g ? optionFor(g, opts) : { id: opts.pinned, name: opts.pinned, setting: '', archetypes: [], props: [], jokeHooks: [] }];
  }
  const used = opts.history ? opts.history.flatMap((c) => (c.genre ? [c.genre] : [])) : recent;
  const order = freshGenres(used, opts.seed, catalog, opts.allowed);
  const keep = opts.keep ? genreKey(opts.keep, catalog) : undefined;
  const pick = order.find((g) => g.id === keep) ?? order[0];
  return pick ? [optionFor(pick, opts)] : [];
}
