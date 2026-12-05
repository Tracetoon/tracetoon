/**
 * Cast generation from a genre's archetype guide (archetypes.json) and its
 * casting rules (casting.json). Ported from the isekai research guide's
 * generator (generate_isekai_party.py): the rules, caps and dependencies are
 * the guide's, now read from the package instead of written into code, so
 * every genre with a guide shares them. The random source is seeded from
 * sha256 like Tracetoon's other host picks; samples differ from the Python
 * script but every verdict matches (tests/fixtures/isekai-parity.json).
 *
 * The guide's caveats hold for every genre: editorial caps are adjustable
 * design policies, not measured genre frequencies, and a valid cast says
 * nothing about audience recognition or comic quality.
 */
import type { Engine } from './engine.ts';
import { presentationOf } from './presentation.ts';
import { seededRandom } from './random.ts';
import type { Archetype, CapCount, GeneratedCast, GenerationConfig, MemberSelector, NoteCondition, PacketMember, Preset } from './types.ts';

export interface Member {
  archetype_id: string;
  narrative_role: 'main' | 'party' | 'world' | string;
  title?: string;
  present_age_group: string;
  romance_enabled: boolean;
  relationship_to_main: string;
  species: string;
  mechanism_tags: string[];
  contribution?: string;
  functions?: string[];
  character_id?: string;
  willing_wielder?: boolean;
  chosen_variant?: string;
  mobility_solution?: string;
  [key: string]: unknown;
}

export interface Cast {
  preset: string;
  seed?: number | string;
  scope?: string;
  members: Member[];
  world_contacts?: Member[];
  overrides?: Record<string, { justification?: string } | unknown>;
  sustain_plan?: string;
  generation_note?: string;
  phase_note?: string;
  protagonist_bundle?: { id?: string; members?: string[] };
  mobility_solution?: string;
  editorial_review_notes?: string[];
  validation?: CastValidation;
  sampling_attempts?: number;
  [key: string]: unknown;
}

export interface CastValidation {
  mechanically_valid: boolean;
  passes_selected_editorial_policies: boolean;
  hard_errors: { rule: string; message: string }[];
  policy_failures: { rule: string; message: string }[];
  warnings: { rule: string; message: string; accepted_exception: string }[];
  recognized_by_audience: 'not_measured';
  coverage: { broad_functions: string[]; missing_functions: string[]; premise_mechanisms: string[]; [cap: string]: number | string[] };
}

const AGE_GROUPS = new Set(['adult', 'child', 'teen', 'nonhuman']);
/** Relationships that never carry romance. */
const NONROMANTIC_RELATIONS = ['familiar', 'ward', 'child', 'sibling', 'parent'];
const DEFAULT_GENERATION_NOTE =
  'Original cast sketch from archetype recipes; not a canonical series roster. Romance remains off until explicit adult relationships are designed.';
/** Casts tried before a preset is declared unsatisfiable. */
const ATTEMPTS = 500;
/** Casts tried before giving up on a lead who isn't resting. */
const LEAD_TRIES = 20;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const asTags = (value: unknown): string[] => (!value ? [] : typeof value === 'string' ? [value] : [...(value as string[])]);
const counter = (xs: string[]) => xs.reduce<Map<string, number>>((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
const list = (config: GenerationConfig, key: string | undefined): string[] => {
  const v = key ? config[key] : undefined;
  return Array.isArray(v) ? (v as string[]) : [];
};
const config = (engine: Engine): GenerationConfig => engine.guide?.generation_config ?? {};
const archetypeOf = (engine: Engine, id: string): Archetype => engine.archetypes[id]!;

export function supportBounds(preset: Partial<Preset>): [number, number] {
  const bounds = preset.support_count ?? preset.minmax ?? [3, 4];
  if (typeof bounds === 'number') return [bounds, bounds];
  if (!Array.isArray(bounds)) return [bounds.min, bounds.max];
  return [bounds[0], bounds[1]];
}

function mechanisms(member: Member, cfg: GenerationConfig): Set<string> {
  return new Set([...asTags(cfg.mechanism_by_id?.[member.archetype_id]), ...asTags(member.mechanism_tags)]);
}

function ageFor(engine: Engine, id: string): string {
  const cfg = config(engine);
  const extra = engine.rules.age_defaults ?? {};
  const explicit = cfg.age_group_by_id?.[id];
  if (explicit) return explicit;
  if ((cfg.child_default_ids ?? []).includes(id) || (extra.child ?? []).includes(id)) return 'child';
  if ((cfg.teen_default_ids ?? []).includes(id) || (extra.teen ?? []).includes(id)) return 'teen';
  if ((extra.nonhuman ?? []).includes(id) || (cfg.nonhuman_default_ids ?? []).includes(id)) return 'nonhuman';
  return 'adult';
}

/** A cast slot for an archetype, with the guide's defaults and the package's overrides. */
export function makeMember(engine: Engine, id: string, role: string, mainId?: string, presetName?: string): Member {
  const cfg = config(engine);
  const archetype = archetypeOf(engine, id);
  const familiar = (cfg.familiar_ids ?? []).includes(id);
  let relation = role === 'main' ? 'self' : role === 'world' ? 'local_contact' : familiar ? 'familiar' : 'companion';
  relation = cfg.relationship_by_id?.[id] ?? relation;
  const result: Member = {
    archetype_id: id,
    narrative_role: role,
    title: archetype.title,
    present_age_group: ageFor(engine, id),
    romance_enabled: false,
    relationship_to_main: relation,
    species: archetype.default_species ?? 'unspecified',
    mechanism_tags: asTags(cfg.mechanism_by_id?.[id]),
    contribution: archetype.core ?? '',
    functions: archetype.functions ?? [],
  };
  for (const o of engine.rules.member_overrides ?? [])
    if ((o.main === undefined || o.main === mainId) && (o.member === undefined || o.member === id) && (o.preset === undefined || o.preset === presetName) && (o.role === undefined || o.role === role))
      Object.assign(result, clone(o.set));
  const overrides = cfg.fixed_instance_overrides_by_main?.[mainId ?? '']?.[id] ?? {};
  Object.assign(result, clone(overrides));
  return result;
}

/** Whether a cast member matches a selector: any value within a key, every key given. */
export function memberMatches(engine: Engine, selector: MemberSelector, member: Member): boolean {
  const a = engine.archetypes[member.archetype_id];
  const any = (want: string[] | undefined, have: string[]) => !want || want.some((w) => have.includes(w));
  return (
    any(selector.ids_any, [member.archetype_id]) &&
    !(selector.exclude_ids ?? []).includes(member.archetype_id) &&
    any(selector.roles_any, [member.narrative_role]) &&
    any(selector.ages_any, [member.present_age_group]) &&
    any(selector.functions_any, a?.functions ?? []) &&
    any(selector.categories_any, a ? [a.category] : []) &&
    any(selector.species_any, [String(member.species ?? a?.default_species ?? '')]) &&
    any(selector.signature_families_any, a ? [a.signature_family] : []) &&
    any(selector.relationships_any, [member.relationship_to_main]) &&
    (selector.flags_all ?? []).every((f) => member[f] === true)
  );
}

const speciesKey = (member: Member, a: Archetype | undefined) =>
  String(member.species ?? a?.default_species ?? '').toLowerCase().replaceAll('-', '_').replaceAll(' ', '_');

/** Whether a member counts toward a cap: any of the count's conditions. */
function countsToward(engine: Engine, count: CapCount, member: Member): boolean {
  const cfg = config(engine);
  const a = engine.archetypes[member.archetype_id];
  const species = speciesKey(member, a);
  return (
    (count.ids_any ?? []).includes(member.archetype_id) ||
    list(cfg, count.ids_in).includes(member.archetype_id) ||
    list(cfg, count.species_in).includes(species) ||
    (count.species_contains ?? []).some((s) => species.includes(s)) ||
    (count.relationships_any ?? []).includes(member.relationship_to_main)
  );
}

/** Hard errors, editorial policy failures and accepted exceptions, as the guide's validate_cast. */
export function validateCast(engine: Engine, cast: Cast, presetOverride?: Partial<Preset>): CastValidation {
  const cfg = config(engine);
  const presetName = cast.preset;
  let preset = (presetOverride ?? engine.guide?.presets[presetName]) as Partial<Preset> | undefined;
  const hard: { rule: string; message: string }[] = [];
  const policy: { rule: string; message: string }[] = [];
  const warnings: { rule: string; message: string; accepted_exception: string }[] = [];
  const fail = (rule: string, message: string) => hard.push({ rule, message });
  const editorial = (rule: string, message: string) => {
    const override = (cast.overrides ?? {})[rule] as { justification?: unknown } | undefined;
    const reason = override && typeof override === 'object' ? override.justification : '';
    if (typeof reason === 'string' && reason.trim().length >= 12) warnings.push({ rule, message, accepted_exception: reason });
    else policy.push({ rule, message });
  };
  if (!preset) {
    fail('preset', `Unknown preset: ${presetName}`);
    preset = {};
  }
  let members = cast.members;
  if (!Array.isArray(members) || !members.length) {
    fail('members', 'A cast requires a nonempty members list.');
    members = [];
  }
  let contacts = cast.world_contacts ?? [];
  if (!Array.isArray(contacts)) {
    fail('world_contacts', 'world_contacts must be a list when supplied.');
    contacts = [];
  }
  const known: Member[] = [];
  [...members, ...contacts].forEach((member, number) => {
    const aid = member.archetype_id;
    if (!engine.archetypes[aid]) {
      fail('archetype', `Unknown archetype ${JSON.stringify(aid)} in member ${number + 1}.`);
      return;
    }
    known.push(member);
    const role = member.narrative_role;
    if (!['main', 'party', 'world'].includes(role)) fail('role', `${aid} needs main, party, or world as narrative_role.`);
    if (!AGE_GROUPS.has(member.present_age_group)) fail('age', `${aid} needs an explicit adult, child, teen, or nonhuman age group.`);
    if (typeof member.romance_enabled !== 'boolean') fail('romance_flag', `${aid} needs an explicit boolean romance_enabled.`);
    if (role === 'party' && !member.relationship_to_main) fail('relationship', `${aid} needs a declared reason or relationship for joining.`);
    if (member.romance_enabled) {
      const relation = member.relationship_to_main;
      if (member.present_age_group !== 'adult') fail('romance_age', `${aid} is not an explicitly adult romantic design.`);
      if (NONROMANTIC_RELATIONS.includes(relation) || (cfg.familiar_ids ?? []).includes(aid))
        fail('romance_relationship', `${aid} has a nonromantic familial or familiar relationship.`);
      if ((cfg.nonromantic_ids ?? []).includes(aid)) fail('romance_catalog', `${aid} uses a nonromantic catalog default.`);
      if (preset!.romance_mode === 'off') fail('romance_mode', `Romance is off in preset ${presetName}.`);
    }
  });

  const active = known.filter((m) => m.narrative_role === 'main' || m.narrative_role === 'party');
  const leads = active.filter((m) => m.narrative_role === 'main');
  const supporters = active.filter((m) => m.narrative_role === 'party');
  const bundle = cast.protagonist_bundle ?? {};
  const bundleValid = !!bundle.id && JSON.stringify([...(bundle.members ?? [])].sort()) === JSON.stringify(leads.map((m) => m.archetype_id).sort());
  if (leads.length !== 1 && !(leads.length > 1 && bundleValid)) fail('main_count', 'Use exactly one protagonist, or an explicitly named bundle listing every co-lead.');
  for (const lead of leads)
    if (preset.main_pool?.length && !preset.main_pool.includes(lead.archetype_id))
      editorial('main_pool', `${lead.archetype_id} is outside this presets normal protagonist pool.`);
  for (const member of supporters)
    if (preset.party_pool?.length && !preset.party_pool.includes(member.archetype_id))
      editorial('party_pool', `${member.archetype_id} is outside this presets normal support pool.`);
  if (preset.support_count !== undefined && preset.support_count !== null) {
    const [low, high] = supportBounds(preset);
    if (!(low <= supporters.length && supporters.length <= high))
      editorial('support_count', `Expected ${low} to ${high} supporting focal characters; found ${supporters.length}.`);
  }

  const characterIds = active.flatMap((m) => (m.character_id ? [m.character_id] : []));
  if (characterIds.length !== new Set(characterIds).size) fail('character_identity', 'Two active entries reuse the same character_id; forms belong to one individual.');
  const counts = counter(active.map((m) => m.archetype_id));
  if ([...counts.values()].some((v) => v > 1))
    editorial('repeated_archetype', 'The same archetype appears more than once; describe the intended twin, rival, or cohort distinction.');
  const signatures = counter(active.map((m) => archetypeOf(engine, m.archetype_id).signature_family ?? m.archetype_id));
  const repeated = [...signatures.entries()].filter(([, v]) => v > 1).map(([k]) => k);
  if (repeated.length && !preset.allow_repeated_signature)
    editorial('repeated_signature', `Repeated dramatic families need an intentional contrast: ${repeated.join(', ')}.`);

  const capCoverage: Record<string, number> = {};
  for (const cap of engine.rules.caps ?? []) {
    const count = active.filter((m) => countsToward(engine, cap.count, m)).length;
    if (cap.coverage) capCoverage[cap.coverage] = count;
    const limit = preset[cap.rule];
    if (typeof limit === 'number' && count > limit)
      editorial(cap.rule, cap.message.replaceAll('{cap}', String(limit)).replaceAll('{count}', String(count)));
  }
  const premiseTags = [...new Set(active.flatMap((m) => [...mechanisms(m, cfg)]))].sort();
  if (preset.novelty_budget !== undefined && preset.novelty_budget !== null && premiseTags.length > preset.novelty_budget)
    editorial('novelty_budget', `Found ${premiseTags.length} separate premise mechanisms against budget ${preset.novelty_budget}: ${premiseTags.join(', ')}.`);

  const functions = new Set(active.flatMap((m) => archetypeOf(engine, m.archetype_id).functions ?? []));
  const missingFunctions = [...new Set(preset.required_functions ?? [])].filter((f) => !functions.has(f)).sort();
  if (missingFunctions.length) editorial('function_coverage', `Missing broad functions for this preset: ${missingFunctions.join(', ')}. Support does not imply healing.`);
  for (const lead of leads) {
    const aid = lead.archetype_id;
    for (const dep of engine.rules.dependencies ?? []) {
      if (dep.main !== aid) continue;
      const declared = dep.or_field ? !!lead[dep.or_field] || !!cast[dep.or_field] : false;
      if (!declared && !supporters.some((m) => memberMatches(engine, dep.supporter, m))) fail(dep.rule, dep.message);
    }
    for (const required of preset.fixed_support_by_main?.[aid] ?? [])
      if (!supporters.some((m) => m.archetype_id === required))
        editorial('fixed_support', `This preset pairs ${aid} with ${required}; a deliberate alternative needs a justified override.`);
  }
  return {
    mechanically_valid: !hard.length,
    passes_selected_editorial_policies: !policy.length,
    hard_errors: hard,
    policy_failures: policy,
    warnings,
    recognized_by_audience: 'not_measured',
    coverage: { broad_functions: [...functions].sort(), missing_functions: missingFunctions, ...capCoverage, premise_mechanisms: premiseTags },
  };
}

function noteHolds(engine: Engine, cast: Cast, when: NoteCondition | undefined): boolean {
  if (!when) return true;
  if ('preset_any' in when) return when.preset_any.includes(cast.preset);
  const matching = cast.members.filter((m) => memberMatches(engine, when.count, m));
  const n = when.distinct ? new Set(matching.map((m) => m.archetype_id)).size : matching.length;
  return n >= when.atLeast;
}

/** The package's notes for a cast: visible creative risks, not rejections (the guide's editorial_notes). */
export function editorialNotes(engine: Engine, cast: Cast): string[] {
  return (engine.rules.editorial_notes ?? []).filter((n) => noteHolds(engine, cast, n.when)).map((n) => n.note);
}

const choice = <T>(rng: () => number, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
const randint = (rng: () => number, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
function sample<T>(rng: () => number, xs: readonly T[], k: number): T[] {
  const pool = [...xs];
  const out: T[] = [];
  for (let i = 0; i < k && pool.length; i++) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]!);
  return out;
}

/**
 * `k` ids from a pool. With the casting rule `match_lead_era`, the lead's own era comes first,
 * so the page's look (the era's style) fits every member; other eras fill only what that era
 * can't, and on later attempts (a required function the era lacks) they mix in.
 */
function eraSample(engine: Engine, rng: () => number, mainId: string, pool: readonly string[], k: number, attempt: number): string[] {
  const era = engine.rules.match_lead_era ? engine.archetypes[mainId]?.era : undefined;
  if (!era) return sample(rng, pool, k);
  const same = pool.filter((id) => engine.archetypes[id]?.era === era);
  const other = pool.filter((id) => engine.archetypes[id]?.era !== era);
  // Half the attempts stay in the era; after that, other eras may fill a role it can't.
  if (attempt < ATTEMPTS / 2 || same.length >= k) {
    const picked = sample(rng, same, k);
    return picked.length >= k ? picked : [...picked, ...sample(rng, other, k - picked.length)];
  }
  return sample(rng, pool, k);
}

/** A seeded cast sketch for a preset, as the guide's generate_cast (up to 500 attempts). */
export function generateCast(engine: Engine, presetName: string, seed: string): Cast {
  const preset = engine.guide?.presets[presetName];
  if (!preset) throw new Error(`Unknown preset: ${presetName}`);
  const cfg = config(engine);
  const rng = seededRandom(`${engine.ns}\0${presetName}\0${seed}`);
  const [low, high] = supportBounds(preset);
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const mainId = choice(rng, preset.main_pool);
    const selected = [...(preset.fixed_support_by_main?.[mainId] ?? [])];
    const count = Math.max(randint(rng, low, high), selected.length);
    const remaining = preset.party_pool.filter((id) => !selected.includes(id));
    if (remaining.length < count - selected.length) continue;
    selected.push(...eraSample(engine, rng, mainId, remaining, count - selected.length, attempt));
    const members = [makeMember(engine, mainId, 'main', mainId, presetName), ...selected.map((id) => makeMember(engine, id, 'party', mainId, presetName))];
    members.forEach((m, i) => (m.character_id = `character_${i + 1}`));
    const cast: Cast = {
      preset: presetName,
      seed,
      scope: preset.scope,
      members,
      overrides: {},
      sustain_plan: preset.sustain_plan ?? 'Specify recovery and resupply.',
      generation_note: engine.rules.generation_note ?? DEFAULT_GENERATION_NOTE,
    };
    const phase = engine.rules.preset_notes?.[presetName];
    if (phase) cast.phase_note = phase.note;
    const result = validateCast(engine, cast);
    if (!result.mechanically_valid || !result.passes_selected_editorial_policies) continue;
    const candidateWorld = preset.world_pool ?? cfg.world_pool_by_preset?.[presetName] ?? engine.rules.world_pools?.[presetName] ?? cfg.world_pool ?? [];
    const worldPool = candidateWorld.filter((id) => engine.archetypes[id]);
    cast.world_contacts = eraSample(engine, rng, mainId, worldPool, Math.min(2, worldPool.length), 0).map((id) => makeMember(engine, id, 'world', mainId, presetName));
    cast.editorial_review_notes = editorialNotes(engine, cast);
    cast.validation = validateCast(engine, cast);
    cast.sampling_attempts = attempt + 1;
    return cast;
  }
  throw new Error(`Could not satisfy preset ${presetName} after ${ATTEMPTS} attempts; inspect its pools, dependencies, and editorial caps.`);
}

/** The preset for a comic, by seeded weight, skipping presets the last few comics used. */
export function presetPick(engine: Engine, seed: string, recent: string[] = []): string {
  const skip = new Set(recent.slice(0, engine.cooldowns.presets));
  const entries = Object.entries(engine.presetWeights).filter(([p]) => !skip.has(p));
  const pool = entries.length ? entries : Object.entries(engine.presetWeights);
  const total = pool.reduce((s, [, w]) => s + w, 0);
  let x = seededRandom(`${engine.ns}-preset\0${seed}`)() * total;
  for (const [p, w] of pool) if ((x -= w) < 0) return p;
  return pool[pool.length - 1]![0];
}

function packetMember(engine: Engine, m: Member, role: PacketMember['role']): PacketMember {
  const a = archetypeOf(engine, m.archetype_id);
  const shown = presentationOf(engine, a.id);
  return {
    archetype: a.id,
    title: a.title,
    role,
    ageGroup: m.present_age_group,
    relationship: m.relationship_to_main,
    species: m.species,
    functions: a.functions ?? [],
    core: a.core,
    look: a.look,
    engine: a.engine,
    kit: a.kit,
    variants: a.variants ?? [],
    ...(m.chosen_variant ? { note: m.chosen_variant } : {}),
    // An audited body replaces the species label: the author describes traits, never "lizardfolk".
    ...(shown ? { species: undefined, look: shown.look ?? a.look, presentation: shown.presentation, notOnPage: shown.notOnPage, ...(shown.core ? { core: shown.core } : {}), ...(shown.variants ? { variants: shown.variants } : {}) } : {}),
  };
}

/** A comic's cast: a weighted preset (skipping recent comics' presets) and a generated, validated cast. */
export function generatedCast(engine: Engine, seed: string, recentPresets: string[] = []): GeneratedCast {
  const presetId = presetPick(engine, seed, recentPresets);
  // Re-seed until no retired archetype is cast (only leads can be retired ones).
  let cast = generateCast(engine, presetId, seed);
  for (let i = 1; [...cast.members, ...(cast.world_contacts ?? [])].some((m) => engine.retired.has(m.archetype_id)); i++)
    cast = generateCast(engine, presetId, `${seed}\0retired${i}`);
  const preset = engine.guide!.presets[presetId]!;
  const hidden = engine.rules.preset_notes?.[presetId]?.for_author === false;
  return {
    preset: { id: presetId, label: preset.label, scope: preset.scope, sustainPlan: cast.sustain_plan ?? '', requiredFunctions: preset.required_functions ?? [] },
    lead: packetMember(engine, cast.members[0]!, 'lead'),
    companions: cast.members.slice(1).map((m) => packetMember(engine, m, 'companion')),
    contacts: (cast.world_contacts ?? []).map((m) => packetMember(engine, m, 'contact')),
    notes: [...(cast.editorial_review_notes ?? []), ...(cast.phase_note && !hidden ? [cast.phase_note] : [])],
    recognitionRule: String(engine.guide!.visual_dimensions?.recognition_rule ?? ''),
    onPage: { ...engine.onPage },
  };
}

/** A cast whose lead isn't resting (on the page in recent comics), when one can be found. */
export function restedCast(engine: Engine, seed: string, recentPresets: string[], resting: string[]): GeneratedCast {
  const rest = new Set(resting);
  let cast = generatedCast(engine, seed, recentPresets);
  for (let k = 1; k < LEAD_TRIES && rest.has(cast.lead.archetype); k++) cast = generatedCast(engine, `${seed}\0lead ${k}`, recentPresets);
  return cast;
}
