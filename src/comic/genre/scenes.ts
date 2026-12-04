/**
 * Cast-compatible gag scenes for a genre's brainstorm, ported from the isekai
 * research agent's match_memes.py. Required cast slots are filled with
 * distinct members of the comic's generated cast, declared conditions are
 * checked, and compatible scenes are ranked by relevance to the PR (80%) and
 * the research's evidence-based priority (20%), with a penalty for repeating a
 * gag family. For isekai the results match the Python matcher exactly
 * (tests/fixtures/isekai-meme-parity.json).
 *
 * The research's caveats hold: the scenes are newly authored adaptations, the
 * priority score is an editorial evidence weight, not a popularity statistic,
 * and lexical relevance is a retrieval filter, not proof of fit.
 */
import type { Engine } from './engine.ts';
import prTopics from './pr-topics.json' with { type: 'json' };
import type { Scene, SceneSelector } from './types.ts';

/** What kind of software change a PR is about, by the words it uses (prefixes; phrases match whole). */
const TOPIC_TERMS = prTopics as Record<string, string[]>;
const STOP = new Set(
  'a an and are as at be been but by can do does for from had has have he her him his how i if in is it its just like me my of on one or our she so that the their them then there these they this to too us was we were what when which who why will with you your'.split(' '),
);
/** `age_presentation` labels that mean an adult design. */
const ADULT_LABELS = new Set(['adult', 'adult_by_design', 'mature_adult', 'adult_or_elder', 'elder', 'adult_presenting']);
const ADULT_PREFIXES = ['adult original', 'adult;', 'adult woman', 'adult worker', 'adult present-day', 'explicit adult', 'elderly adult'];

export interface Actor {
  instance_id: string;
  archetype_id: string;
  name: string;
  category: string;
  functions: string[];
  species?: string;
  signature_family?: string;
  present_age_group: string;
}

export interface MatchContext {
  characters: Actor[];
  world_rules: string[];
  mechanisms: Record<string, string>;
  relationships: { a: string; b: string; type: string }[];
}

const tokenise = (text: string) => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((x) => !STOP.has(x) && x.length > 1);

/** A cast (archetype ids, repeats are distinct instances) as the matcher's context. */
export function matchContext(engine: Engine, ids: string[], worldRules: string[] = []): MatchContext {
  const config = engine.guide?.generation_config ?? {};
  const characters: Actor[] = [];
  const mechanisms: Record<string, string> = {};
  ids.forEach((id, i) => {
    const base = engine.archetypes[id];
    if (!base) throw new Error(`Unknown archetype_id: ${id}`);
    const instance = `${id}_${i + 1}`;
    let age: string | undefined = config.age_group_by_id?.[id];
    if (age === undefined) {
      const label = String(base.age_presentation ?? '').toLowerCase();
      age = ADULT_LABELS.has(label) || ADULT_PREFIXES.some((p) => label.startsWith(p)) ? 'adult' : 'unknown';
    }
    characters.push({ instance_id: instance, archetype_id: id, name: base.title, category: base.category, functions: base.functions ?? [], species: base.default_species, signature_family: base.signature_family, present_age_group: age });
    const mechanism = config.mechanism_by_id?.[id];
    if (mechanism) mechanisms[instance] = mechanism;
  });
  return { characters, world_rules: [...new Set(worldRules)].sort(), mechanisms, relationships: [] };
}

export function selectorMatches(selector: SceneSelector, actor: Actor): boolean {
  const positive = Object.keys(selector).filter((k) => k !== 'exclude_ids');
  if (!positive.length) return false;
  if (selector.exclude_ids?.includes(actor.archetype_id)) return false;
  if (selector.ids_any && !selector.ids_any.includes(actor.archetype_id)) return false;
  if (selector.categories_any && !selector.categories_any.includes(actor.category)) return false;
  if (selector.species_any && !selector.species_any.includes(actor.species ?? '')) return false;
  if (selector.signature_families_any && !selector.signature_families_any.includes(actor.signature_family ?? '')) return false;
  if (selector.functions_any && !selector.functions_any.some((f) => actor.functions.includes(f))) return false;
  return true;
}

type Assignment = Record<string, Actor>;

function conditionStatus(entry: Scene, assignment: Assignment, context: MatchContext): ['eligible' | 'conditional' | 'blocked', string[]] {
  const rules = entry.conditions ?? { world_rules_all: [], relationships_all: [], adults_only_slots: [] };
  const unresolved: string[] = [];
  const available = new Set(context.world_rules);
  const performer = assignment.performer;
  if (performer && context.mechanisms[performer.instance_id]) available.add(context.mechanisms[performer.instance_id]!);
  for (const rule of rules.world_rules_all ?? []) if (!available.has(rule)) unresolved.push(`Enable or confirm world rule: ${rule}`);
  for (const slot of rules.adults_only_slots ?? []) {
    const age = assignment[slot]?.present_age_group ?? 'unknown';
    if (age === 'child' || age === 'teen') return ['blocked', [`Romantic scene does not fit the present age of slot: ${slot}`]];
    if (age !== 'adult') unresolved.push(`Confirm adult presentation for slot: ${slot}`);
  }
  for (const relation of rules.relationships_all ?? []) {
    const a = assignment[relation.a]!.instance_id;
    const b = assignment[relation.b]!.instance_id;
    const observed = new Set(context.relationships.filter((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a)).map((r) => r.type));
    if (relation.any_of.some((t) => observed.has(t))) continue;
    if (observed.size) return ['blocked', [`Declared relationship does not match: ${a} / ${b}`]];
    unresolved.push(`Confirm relationship ${a} / ${b}: ${relation.any_of.join(', ')}`);
  }
  return [unresolved.length ? 'conditional' : 'eligible', unresolved];
}

export type MatchResult =
  | { status: 'eligible' | 'conditional'; assignment: Assignment; unresolved_conditions: string[] }
  | { status: 'missing_cast' | 'blocked'; missing_slots: string[]; reason?: string[] };

export function matchEntry(entry: Scene, context: MatchContext): MatchResult {
  const required = entry.cast.slots.filter((s) => !s.optional);
  const choices = Object.fromEntries(required.map((s) => [s.slot, context.characters.filter((a) => selectorMatches(s.selector, a))])) as Record<string, Actor[]>;
  const empty = required.filter((s) => !choices[s.slot]!.length).map((s) => s.slot);
  if (empty.length) return { status: 'missing_cast', missing_slots: empty };
  const ordered = [...required].sort((x, y) => choices[x.slot]!.length - choices[y.slot]!.length);
  let bestConditional: { status: 'conditional'; assignment: Assignment; unresolved_conditions: string[] } | undefined;
  let eligible: { status: 'eligible'; assignment: Assignment; unresolved_conditions: string[] } | undefined;
  const rejected: string[] = [];
  const walk = (index: number, assignment: Assignment, used: Set<string>) => {
    if (eligible) return;
    if (index === ordered.length) {
      const [status, notes] = conditionStatus(entry, assignment, context);
      if (status === 'blocked') {
        rejected.push(...notes);
        return;
      }
      if (status === 'eligible') eligible = { status, assignment: { ...assignment }, unresolved_conditions: notes };
      else if (!bestConditional || notes.length < bestConditional.unresolved_conditions.length)
        bestConditional = { status: 'conditional', assignment: { ...assignment }, unresolved_conditions: notes };
      return;
    }
    const key = ordered[index]!.slot;
    for (const actor of choices[key]!) {
      if (used.has(actor.instance_id)) continue;
      assignment[key] = actor;
      walk(index + 1, assignment, new Set([...used, actor.instance_id]));
      delete assignment[key];
      if (eligible) return;
    }
  };
  walk(0, {}, new Set());
  const result = eligible ?? bestConditional;
  if (!result)
    return { status: rejected.length ? 'blocked' : 'missing_cast', missing_slots: [], reason: rejected.length ? [...new Set(rejected)].sort() : ['Required roles cannot be assigned to distinct character instances.'] };
  const used = new Set(Object.values(result.assignment).map((a) => a.instance_id));
  for (const slot of entry.cast.slots) {
    if (!slot.optional) continue;
    for (const actor of context.characters)
      if (!used.has(actor.instance_id) && selectorMatches(slot.selector, actor)) {
        result.assignment[slot.slot] = actor;
        used.add(actor.instance_id);
        break;
      }
  }
  return result;
}

/** Python's round(x, 2), for scores compared and reported like the original. */
const round2 = (x: number) => Number(x.toFixed(2));

export function relevance(entry: Scene, query: string): [number, string[], string[]] {
  const queryWords = new Set(tokenise(query));
  if (!queryWords.size) return [0, [], []];
  const clean = (query.toLowerCase().match(/[a-z0-9]+/g) ?? []).join(' ');
  const topics = Object.entries(TOPIC_TERMS)
    .filter(([, terms]) => terms.some((term) => (term.includes(' ') ? clean.includes(term) : [...queryWords].some((w) => w.startsWith(term)))))
    .map(([t]) => t);
  const matchedTopics = [...new Set(topics)].filter((t) => (entry.joke_topics ?? []).includes(t)).sort();
  const fields: [string, number][] = [
    [(entry.keywords ?? []).join(' '), 2.0],
    [entry.title, 1.4],
    [entry.use, 1.8],
    [entry.meme, 0.7],
  ];
  let weighted = 0;
  const hitWords = new Set<string>();
  for (const [text, weight] of fields) {
    const words = new Set(tokenise(text));
    const hits = [...queryWords].filter((q) => words.has(q) || (q.length >= 5 && [...words].some((w) => w.startsWith(q) || (q.startsWith(w) && w.length >= 5))));
    weighted += hits.length * weight;
    for (const h of hits) hitWords.add(h);
  }
  const lexical = Math.min(45, (45 * weighted) / Math.max(1, queryWords.size * 2.2));
  const topical = Math.min(55, 32 * matchedTopics.length);
  return [round2(lexical + topical), matchedTopics, [...hitWords].sort()];
}

export interface Suggestion {
  id: string;
  title: string;
  meme: string;
  use: string;
  family: string;
  status: 'eligible' | 'conditional';
  score: number;
  relevance_score: number;
  matched_topics: string[];
  assignment: Record<string, string>;
  unresolved_conditions: string[];
}

/** Rank compatible scenes, up to `limit` honest matches (the original's suggest(), fixed-cast mode). */
export function suggest(
  engine: Engine,
  context: MatchContext,
  joke = '',
  opts: { limit?: number; includeConditional?: boolean; minRelevance?: number; pool?: Scene[] } = {},
): { suggestions: Suggestion[]; counts: Record<string, number>; filtered: number } {
  const limit = opts.limit ?? 3;
  const minRelevance = opts.minRelevance ?? 8;
  const hasQuery = joke.trim().length > 0;
  let filtered = 0;
  const counts: Record<string, number> = { eligible: 0, conditional: 0, missing_cast: 0, blocked: 0 };
  const candidates: { entry: Scene; match: Extract<MatchResult, { status: 'eligible' | 'conditional' }>; relevance: number; topics: string[]; base: number }[] = [];
  for (const entry of opts.pool ?? engine.scenes) {
    const match = matchEntry(entry, context);
    counts[match.status]!++;
    if (match.status !== 'eligible' && !(opts.includeConditional && match.status === 'conditional')) continue;
    const [topical, topics] = relevance(entry, joke);
    if (hasQuery && topical < minRelevance) {
      filtered++;
      continue;
    }
    const priority = Number(entry.priority?.score ?? 0);
    let base = hasQuery ? 0.8 * topical + 0.2 * priority : priority;
    if (match.status === 'conditional') base -= 12;
    candidates.push({ entry, match: match as Extract<MatchResult, { status: 'eligible' | 'conditional' }>, relevance: topical, topics, base });
  }
  const chosen: Suggestion[] = [];
  const familyCount: Record<string, number> = {};
  while (candidates.length && chosen.length < limit) {
    candidates.sort((x, y) => {
      const dx = -(x.base - 14 * (familyCount[x.entry.family] ?? 0));
      const dy = -(y.base - 14 * (familyCount[y.entry.family] ?? 0));
      if (dx !== dy) return dx - dy;
      if (x.relevance !== y.relevance) return y.relevance - x.relevance;
      return x.entry.id < y.entry.id ? -1 : x.entry.id > y.entry.id ? 1 : 0;
    });
    const c = candidates.shift()!;
    const penalty = 14 * (familyCount[c.entry.family] ?? 0);
    familyCount[c.entry.family] = (familyCount[c.entry.family] ?? 0) + 1;
    chosen.push({
      id: c.entry.id,
      title: c.entry.title,
      meme: c.entry.meme,
      use: c.entry.use,
      family: c.entry.family,
      status: c.match.status,
      score: round2(c.base - penalty),
      relevance_score: c.relevance,
      matched_topics: c.topics,
      assignment: Object.fromEntries(Object.entries(c.match.assignment).map(([slot, actor]) => [slot, actor.archetype_id])),
      unresolved_conditions: c.match.unresolved_conditions,
    });
  }
  return { suggestions: chosen, counts, filtered };
}
