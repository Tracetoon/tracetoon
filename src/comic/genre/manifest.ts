/**
 * The genre manifest, `genre.md`: Markdown with a small frontmatter block
 * (scalars and `- item` lists) and an optional body of extra direction for the
 * comic author. It is the whole of a simple genre, and the manifest of a genre
 * package folder whose JSON data files (archetypes, settings, staples...) the
 * genre engine reads. Pure: text in, genre and problems out.
 */
import { CAST_ROLES, LEAD_AXES, MAX_CAST_ENTRY, parseCastEntry, type CastPersona } from '../casting.ts';
import { FRANCHISE_NAMES } from '../franchise.ts';
import { MAX_MEME_ENTRY, parseMemeEntry, parseStyleMixEntry, withIds } from '../memes.ts';
import { styleById } from '../styles.ts';
import { MAX_GENRE_CHARS, type Genre } from './types.ts';

export interface GenreFileProblem {
  where: string;
  problem: string;
  severity?: 'warning';
}

export interface ParsedGenreFile {
  genre?: Genre;
  problems: GenreFileProblem[];
}

const ID = /^[a-z0-9][a-z0-9-]*$/;
const LIMITS = {
  name: MAX_GENRE_CHARS,
  setting: 240,
  item: 100,
  notes: 2000,
  audience: 80,
} as const;
const LISTS = {
  archetypes: { min: 1, max: 8 },
  props: { min: 1, max: 10 },
  jokeHooks: { min: 0, max: 8 },
  styles: { min: 0, max: 6 },
  cast: { min: 0, max: 48 },
  diverseCast: { min: 0, max: 120 },
  leads: { min: 0, max: 80 },
  memes: { min: 0, max: 400 },
  styleMix: { min: 0, max: 6 },
  replaces: { min: 0, max: 8 },
} as const;
type ListKey = keyof typeof LISTS;
const SCALARS = ['id', 'name', 'setting'] as const;
/**
 * Optional scalars: `extends: <built-in genre id>` reuses that genre's data
 * files (its archetype guide, settings, staples...) with this manifest;
 * `audience` names who a brainstorm judge picks the most enjoyable idea for;
 * `brainstorm: off` writes the comics directly instead of brainstorming ideas
 * first; `settings: choose` offers three settings to pick from instead of
 * assigning one, `settings: free` lets the author choose any place (the
 * office check still applies); `tropes: off` offers no genre staples or memes;
 * `status: ready` marks a finished package that takes turns in the genre
 * rotation, `status: backlog` one that is never assigned but can still be
 * pinned (config `genre`). A genre without a status takes turns. `weight`
 * (default 1) sets how often it comes round: 0.5 is about half as often once
 * several genres take turns, for a genre with less source material.
 */
const OPTIONAL_SCALARS = ['extends', 'audience', 'brainstorm', 'settings', 'tropes', 'status', 'weight'] as const;
/** Fields an earlier Tracetoon read, with what replaced them. */
const RETIRED_FIELDS: Record<string, string> = { casting: 'reuse a built-in genre’s archetype guide with `extends: <genre id>`' };
const KNOWN = new Set<string>([...SCALARS, ...OPTIONAL_SCALARS, ...Object.keys(LISTS)]);

const unquote = (v: string) => {
  const t = v.trim();
  return t.length >= 2 && /^(["']).*\1$/.test(t) ? t.slice(1, -1) : t;
};

/** Splits `---` frontmatter into scalars and lists; returns the body after it. */
function frontmatter(text: string): {
  fields: Map<string, string | string[]>;
  body: string;
  problems: GenreFileProblem[];
} {
  const problems: GenreFileProblem[] = [];
  const fields = new Map<string, string | string[]>();
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    problems.push({ where: 'file', problem: 'must start with a `---` frontmatter block' });
    return { fields, body: '', problems };
  }
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end < 0) {
    problems.push({ where: 'file', problem: 'the frontmatter block has no closing `---`' });
    return { fields, body: '', problems };
  }
  let list: string | undefined;
  for (const [i, raw] of lines.slice(1, end).entries()) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const item = /^\s+-\s+(.*)$/.exec(line) ?? /^-\s+(.*)$/.exec(line);
    if (item) {
      const cur = list ? fields.get(list) : undefined;
      if (!list || !Array.isArray(cur)) {
        problems.push({ where: `line ${i + 2}`, problem: 'a `- item` outside a list field' });
        continue;
      }
      cur.push(unquote(item[1]!));
      continue;
    }
    const kv = /^([A-Za-z][A-Za-z0-9]*):\s*(.*)$/.exec(line);
    if (!kv) {
      problems.push({ where: `line ${i + 2}`, problem: 'expected `key: value` or `- item`' });
      continue;
    }
    const [, key, value] = kv as unknown as [string, string, string];
    if (fields.has(key)) problems.push({ where: key, problem: 'appears twice' });
    if (value.trim()) {
      fields.set(key, unquote(value));
      list = undefined;
    } else {
      fields.set(key, []);
      list = key;
    }
  }
  return { fields, body: lines.slice(end + 1).join('\n').trim(), problems };
}

/** Reads and validates one genre file's text. `path` is only recorded. */
export function parseGenreFile(
  text: string,
  opts: { path?: string; source?: Genre['source'] } = {},
): ParsedGenreFile {
  const { fields, body, problems } = frontmatter(text);
  if (problems.some((p) => p.where === 'file')) return { problems };
  const bad = (where: string, problem: string) => problems.push({ where, problem });

  for (const key of fields.keys())
    if (RETIRED_FIELDS[key]) bad(key, `is no longer read: ${RETIRED_FIELDS[key]}`);
    else if (!KNOWN.has(key))
      bad(key, `unknown field; use ${[...KNOWN].join(', ')}`);

  const scalar = (key: (typeof SCALARS)[number]): string => {
    const v = fields.get(key);
    if (v === undefined || (typeof v === 'string' && !v.trim())) {
      bad(key, 'is required');
      return '';
    }
    if (Array.isArray(v)) {
      bad(key, 'must be one line of text, not a list');
      return '';
    }
    return v.trim();
  };
  const id = scalar('id').toLowerCase();
  const name = scalar('name');
  const setting = scalar('setting');
  if (id && (!ID.test(id) || id.length > MAX_GENRE_CHARS))
    bad('id', `use lowercase letters, digits and dashes, under ${MAX_GENRE_CHARS} characters`);
  if (name.length > LIMITS.name) bad('name', `keep it under ${LIMITS.name} characters`);
  if (setting.length > LIMITS.setting) bad('setting', `keep it under ${LIMITS.setting} characters`);

  const list = (key: ListKey): string[] => {
    const v = fields.get(key);
    if (v === undefined) {
      if (LISTS[key].min) bad(key, `is required: a list of ${LISTS[key].min}–${LISTS[key].max} items`);
      return [];
    }
    if (!Array.isArray(v)) {
      bad(key, 'must be a list (`- item` lines under it)');
      return [];
    }
    const items = v.map((s) => s.trim()).filter(Boolean);
    if (items.length < LISTS[key].min || items.length > LISTS[key].max)
      bad(key, `needs ${LISTS[key].min}–${LISTS[key].max} items (has ${items.length})`);
    const limit = key === 'cast' || key === 'diverseCast' || key === 'leads' ? MAX_CAST_ENTRY : key === 'memes' ? MAX_MEME_ENTRY : LIMITS.item;
    items.forEach((s, i) => {
      if (s.length > limit) bad(`${key}[${i}]`, `keep it under ${limit} characters`);
    });
    return items;
  };
  const extendsField = fields.get('extends');
  if (extendsField !== undefined && (typeof extendsField !== 'string' || !ID.test(extendsField))) bad('extends', 'must be the id of a built-in genre with a package (tracetoon genre list)');
  const extendsId = typeof extendsField === 'string' ? extendsField : undefined;
  const audience = fields.get('audience');
  if (audience !== undefined && (typeof audience !== 'string' || !audience.trim() || audience.length > LIMITS.audience)) bad('audience', `must be one line under ${LIMITS.audience} characters, e.g. "a long-time space opera fan"`);
  const brainstorm = fields.get('brainstorm');
  if (brainstorm !== undefined && brainstorm !== 'on' && brainstorm !== 'off') bad('brainstorm', 'must be on or off');
  const settings = fields.get('settings');
  if (settings !== undefined && settings !== 'choose' && settings !== 'assigned' && settings !== 'free') bad('settings', 'must be assigned, choose or free');
  const tropes = fields.get('tropes');
  if (tropes !== undefined && tropes !== 'on' && tropes !== 'off') bad('tropes', 'must be on or off');
  const status = fields.get('status');
  if (status !== undefined && status !== 'ready' && status !== 'backlog') bad('status', 'must be ready or backlog');
  const weightField = fields.get('weight');
  const weight = typeof weightField === 'string' && /^\d+(\.\d+)?$/.test(weightField.trim()) ? Number(weightField) : NaN;
  if (weightField !== undefined && !(weight > 0 && weight <= 10)) bad('weight', 'must be a number above 0 and at most 10 (1 is the default)');
  const archetypes = list('archetypes');
  const props = list('props');
  const jokeHooks = list('jokeHooks');
  const styles = list('styles').map((s) => s.toLowerCase());
  // A persona roster: `role: name — details`. The author is offered five per comic.
  const castEntries = list('cast');
  const cast: CastPersona[] = [];
  castEntries.forEach((e, i) => {
    const persona = parseCastEntry(e);
    if (!persona) bad(`cast[${i}]`, `write it as "role: name — details", role one of ${CAST_ROLES.join(', ')}`);
    else if (cast.some((c) => c.id === persona.id)) bad(`cast[${i}]`, `"${persona.name}" repeats another persona's name`);
    else cast.push(persona);
  });
  // Diverse archetypes from the genre's source works: `role: name — details`, any role word.
  const diverseEntries = list('diverseCast');
  const diverseCast: CastPersona[] = [];
  diverseEntries.forEach((e, i) => {
    const persona = parseCastEntry(e, { anyRole: true });
    if (!persona) bad(`diverseCast[${i}]`, 'write it as "role: name — details"');
    else if (diverseCast.some((c) => c.id === persona.id) || cast.some((c) => c.id === persona.id)) bad(`diverseCast[${i}]`, `"${persona.name}" repeats another persona's name`);
    else diverseCast.push(persona);
  });
  // Leads: `axis: name — details`, axis one of stereotype, gender, orientation, race.
  const leadEntries = list('leads');
  const leads: CastPersona[] = [];
  leadEntries.forEach((e, i) => {
    const persona = parseCastEntry(e, { anyRole: true });
    if (!persona || !(LEAD_AXES as readonly string[]).includes(persona.role)) bad(`leads[${i}]`, `write it as "axis: name — details", axis one of ${LEAD_AXES.join(', ')}`);
    else if (leads.some((c) => c.id === persona.id)) bad(`leads[${i}]`, `"${persona.name}" repeats another lead's name`);
    else leads.push(persona);
  });
  // Genre memes: `tier roles: meme — use`. Each comic is offered three.
  const memeEntries = list('memes');
  const rawMemes = memeEntries.flatMap((e, i) => {
    const m = parseMemeEntry(e);
    if (!m) bad(`memes[${i}]`, 'write it as "tier roles: meme — use", tier 1 (iconic) to 3 (deep cut), roles comma-separated or any');
    return m ? [m] : [];
  });
  // Style mix: `style weight`; the host assigns each comic's style from it.
  const styleMix: Record<string, number> = {};
  list('styleMix').forEach((e, i) => {
    const pair = parseStyleMixEntry(e);
    if (!pair) bad(`styleMix[${i}]`, 'write it as "style-id weight", e.g. "webcomic 7"');
    else if (!styleById(pair[0])) bad(`styleMix[${i}]`, `"${pair[0]}" is not a Tracetoon style id (see references/styles.md)`);
    else styleMix[pair[0]] = pair[1];
  });
  styles.forEach((s, i) => {
    if (!styleById(s)) bad(`styles[${i}]`, `"${s}" is not a Tracetoon style id (see references/styles.md)`);
  });
  // Genre ids this one replaced: pins and comic history naming them count as this genre.
  const replaces = list('replaces').map((r) => r.toLowerCase());
  replaces.forEach((r, i) => {
    if (!ID.test(r)) bad(`replaces[${i}]`, 'must be a genre id (lowercase letters, digits and dashes)');
    else if (r === id) bad(`replaces[${i}]`, "is this genre's own id");
  });
  if (body.length > LIMITS.notes) bad('body', `keep the notes under ${LIMITS.notes} characters`);

  const texts: [string, string][] = [
    ['name', name],
    ['setting', setting],
    ...(typeof audience === 'string' ? [['audience', audience] as [string, string]] : []),
    ...archetypes.map((s, i): [string, string] => [`archetypes[${i}]`, s]),
    ...props.map((s, i): [string, string] => [`props[${i}]`, s]),
    ...jokeHooks.map((s, i): [string, string] => [`jokeHooks[${i}]`, s]),
    ...castEntries.map((s, i): [string, string] => [`cast[${i}]`, s]),
    ...memeEntries.map((s, i): [string, string] => [`memes[${i}]`, s]),
    ...diverseEntries.map((s, i): [string, string] => [`diverseCast[${i}]`, s]),
    ...leadEntries.map((s, i): [string, string] => [`leads[${i}]`, s]),
    ['body', body],
  ];
  for (const [where, s] of texts) {
    const hit = FRANCHISE_NAMES.exec(s);
    if (hit)
      problems.push({
        where,
        problem: `"${hit[0]}" names a specific work's character, ship or trademark; generalize to the archetype`,
        severity: 'warning',
      });
  }

  if (problems.some((p) => p.severity !== 'warning')) return { problems };
  return {
    genre: {
      id,
      name,
      setting,
      archetypes,
      props,
      jokeHooks,
      styles,
      ...(body ? { notes: body } : {}),
      ...(cast.length ? { cast } : {}),
      ...(diverseCast.length ? { diverseCast } : {}),
      ...(leads.length ? { leads } : {}),
      ...(typeof audience === 'string' && audience.trim() ? { audience: audience.trim() } : {}),
      ...(extendsId ? { extends: extendsId } : {}),
      ...(brainstorm === 'off' ? { brainstorm: false } : brainstorm === 'on' ? { brainstorm: true } : {}),
      ...(settings === 'choose' ? { settingChoice: true } : settings === 'free' ? { settingFree: true } : {}),
      ...(tropes === 'off' ? { tropes: false } : {}),
      ...(status === 'ready' || status === 'backlog' ? { status } : {}),
      ...(weightField !== undefined && weight > 0 && weight <= 10 && weight !== 1 ? { weight } : {}),
      ...(replaces.length ? { replaces } : {}),
      ...(rawMemes.length ? { memes: withIds(rawMemes) } : {}),
      ...(Object.keys(styleMix).length ? { styleMix } : {}),
      ...(opts.source ? { source: opts.source } : {}),
      ...(opts.path ? { path: opts.path } : {}),
    },
    problems,
  };
}
