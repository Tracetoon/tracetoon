/**
 * The one validator for genre package data files, used for built-in genres,
 * `tracetoon genre check` and every user or repo genre folder. A package is
 * data only: each file must have the documented shape (unknown keys are
 * errors, so a typo can't silently change a rule), stay within size limits,
 * and refer only to ids it defines. Word lists are checked as words.ts words,
 * never compiled as regex. Page-facing text that names a franchise is a
 * warning; anchor, series and source fields are for judges and write-ups and
 * may name the works they cite.
 */
import { FRANCHISE_NAMES } from '../franchise.ts';
import { styleById } from '../styles.ts';
import { DEFAULT_COOLDOWNS, MAX_COOLDOWN } from './engine.ts';
import { wordProblem } from './words.ts';
import { PACKAGE_FILES, PACKAGE_ID, PRESET_ID, SETTING_ID, type GenrePackage, type PackageFileName } from './types.ts';

export interface PackageProblem {
  where: string;
  problem: string;
  severity?: 'warning';
}

/** The largest data file, and the largest package, in bytes. */
export const MAX_FILE_BYTES = 1_000_000;
export const MAX_PACKAGE_BYTES = 4_000_000;

type Check = (v: unknown, at: string, out: PackageProblem[]) => void;
const join = (at: string, key: string | number) => (typeof key === 'number' ? `${at}[${key}]` : at ? `${at}.${key}` : key);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const SHORT = 200;
const LONG = 2000;

function str(o: { max?: number; pattern?: RegExp; patternHint?: string; oneOf?: readonly string[]; words?: boolean } = {}): Check {
  return (v, at, out) => {
    if (typeof v !== 'string') return void out.push({ where: at, problem: 'must be text' });
    if (!v.trim()) return void out.push({ where: at, problem: 'must not be empty' });
    if (v.length > (o.max ?? LONG)) out.push({ where: at, problem: `keep it under ${o.max ?? LONG} characters` });
    if (o.pattern && !o.pattern.test(v)) out.push({ where: at, problem: o.patternHint ?? `must match ${o.pattern}` });
    if (o.oneOf && !o.oneOf.includes(v)) out.push({ where: at, problem: `must be one of ${o.oneOf.join(', ')}` });
    if (o.words) {
      const p = wordProblem(v);
      if (p) out.push({ where: at, problem: p });
    }
  };
}
const num = (o: { min?: number; max?: number; int?: boolean } = {}): Check => (v, at, out) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return void out.push({ where: at, problem: 'must be a number' });
  if (o.int && !Number.isInteger(v)) out.push({ where: at, problem: 'must be a whole number' });
  if (o.min !== undefined && v < o.min) out.push({ where: at, problem: `must be at least ${o.min}` });
  if (o.max !== undefined && v > o.max) out.push({ where: at, problem: `must be at most ${o.max}` });
};
const bool: Check = (v, at, out) => void (typeof v !== 'boolean' && out.push({ where: at, problem: 'must be true or false' }));
/** Any JSON value: documentation the engine never reads. */
const any: Check = () => {};
const nullable = (c: Check): Check => (v, at, out) => (v === null ? undefined : c(v, at, out));
function arr(item: Check, o: { min?: number; max?: number } = {}): Check {
  return (v, at, out) => {
    if (!Array.isArray(v)) return void out.push({ where: at, problem: 'must be a list' });
    if (o.min !== undefined && v.length < o.min) out.push({ where: at, problem: `needs at least ${o.min} items` });
    if (o.max !== undefined && v.length > o.max) out.push({ where: at, problem: `keep it to ${o.max} items` });
    v.forEach((x, i) => item(x, join(at, i), out));
  };
}
function obj(shape: Record<string, Check>, required: string[] = [], o: { open?: boolean } = {}): Check {
  return (v, at, out) => {
    if (!isObj(v)) return void out.push({ where: at, problem: 'must be an object' });
    for (const k of required) if (v[k] === undefined) out.push({ where: join(at, k), problem: 'is required' });
    for (const [k, x] of Object.entries(v)) {
      const c = shape[k];
      if (c) c(x, join(at, k), out);
      else if (!o.open) out.push({ where: join(at, k), problem: `unknown field; use ${Object.keys(shape).join(', ')}` });
    }
  };
}
function rec(value: Check, o: { key?: RegExp; keyHint?: string; max?: number } = {}): Check {
  return (v, at, out) => {
    if (!isObj(v)) return void out.push({ where: at, problem: 'must be an object' });
    const entries = Object.entries(v);
    if (o.max !== undefined && entries.length > o.max) out.push({ where: at, problem: `keep it to ${o.max} entries` });
    for (const [k, x] of entries) {
      if (o.key && !o.key.test(k)) out.push({ where: join(at, k), problem: o.keyHint ?? `key must match ${o.key}` });
      value(x, join(at, k), out);
    }
  };
}
function either(a: Check, b: Check): Check {
  return (v, at, out) => {
    const first: PackageProblem[] = [];
    a(v, at, first);
    if (!first.length) return;
    const second: PackageProblem[] = [];
    b(v, at, second);
    if (second.length) out.push(...first);
  };
}

const id = str({ max: 40, pattern: PACKAGE_ID, patternHint: 'use letters, digits, - and _ (at most 40 characters), starting with a letter or digit' });
const trope = str({ max: 40, pattern: /^[a-z0-9][a-z0-9-]{0,39}$/, patternHint: 'use lowercase letters, digits and - (at most 40 characters)' });
const presetId = str({ max: 40, pattern: PRESET_ID, patternHint: 'use lowercase letters, digits and _, starting with a letter' });
const ids = (max = 300) => arr(id, { max });
const text = (max = LONG) => str({ max });
const texts = (maxItems = 20, max = LONG) => arr(text(max), { max: maxItems });
const words = (max = 200) => arr(str({ words: true }), { max });
const url = str({ max: 600, pattern: /^https?:\/\/\S+$/, patternHint: 'must be an http(s) URL' });

const anchor = obj({ series: text(SHORT), characters: texts(20, SHORT), connection: text(), evidence_urls: arr(url, { max: 10 }), source_ids: arr(text(40), { max: 20 }) }, ['series']);
const archetype = obj(
  {
    id,
    title: text(SHORT),
    category: str({ oneOf: ['main', 'party', 'world'] }),
    recurrence: text(60),
    genre_lanes: arr(text(60), { max: 20 }),
    core: text(),
    look: text(),
    engine: text(),
    kit: text(),
    variants: texts(12),
    anchors: arr(anchor, { max: 12 }),
    default_species: text(60),
    functions: arr(text(40), { max: 10 }),
    signature_family: text(80),
    premise_cost: num({ min: 0, max: 10 }),
    age_presentation: text(SHORT),
    romance_default: text(60),
    pairs_well: arr(text(SHORT), { max: 20 }),
    avoid_redundancy: text(),
    source_ids: arr(text(40), { max: 30 }),
    design_status: text(),
    preset_eligibility: arr(presetId, { max: 40 }),
    identity_notes: rec(text()),
    era: str({ max: 20, pattern: /^[a-z][a-z0-9-]*$/, patternHint: 'use a short lowercase word, e.g. classic, modern, anime' }),
  },
  ['id', 'title', 'category', 'core', 'look', 'engine', 'kit', 'variants', 'default_species', 'functions', 'signature_family', 'age_presentation', 'romance_default', 'preset_eligibility'],
);
const bounds = either(num({ min: 0, max: 12, int: true }), either(arr(num({ min: 0, max: 12, int: true }), { min: 2, max: 2 }), obj({ min: num({ min: 0, max: 12, int: true }), max: num({ min: 0, max: 12, int: true }) }, ['min', 'max'])));
/** Preset keys besides these are caps named in casting.json (numbers or null). */
const PRESET_KEYS: Record<string, Check> = {
  label: text(SHORT),
  scope: text(80),
  main_pool: ids(100),
  party_pool: ids(200),
  support_count: bounds,
  minmax: arr(num({ min: 0, max: 12, int: true }), { min: 2, max: 2 }),
  fixed_support_by_main: rec(ids(12), { key: PACKAGE_ID }),
  required_functions: arr(text(40), { max: 10 }),
  novelty_budget: nullable(num({ min: 0, max: 10, int: true })),
  allow_repeated_signature: bool,
  romance_mode: str({ oneOf: ['off', 'optional_adults_only'] }),
  sustain_plan: text(),
  world_pool: ids(100),
  description: text(),
};
const generationConfig = obj(
  {
    mechanism_by_id: rec(text(60), { key: PACKAGE_ID }),
    age_group_by_id: rec(str({ oneOf: ['adult', 'child', 'teen', 'nonhuman'] }), { key: PACKAGE_ID }),
    relationship_by_id: rec(text(60), { key: PACKAGE_ID }),
    fixed_instance_overrides_by_main: rec(rec(rec(any), { key: PACKAGE_ID }), { key: PACKAGE_ID }),
    child_default_ids: ids(),
    teen_default_ids: ids(),
    nonhuman_default_ids: ids(),
    familiar_ids: ids(),
    nonromantic_ids: ids(),
    mascot_ids: ids(),
    world_pool: ids(),
    world_pool_by_preset: rec(ids(100), { key: PRESET_ID }),
  },
  [],
  // Other keys are named id or species lists (for caps) and guide documentation.
  { open: true },
);
const archetypesFile = obj(
  {
    schema_version: any,
    metadata: any,
    classification: any,
    archetypes: arr(archetype, { min: 1, max: 300 }),
    presets: rec((v, at, out) => {
      if (!isObj(v)) return void out.push({ where: at, problem: 'must be an object' });
      for (const k of ['label', 'scope', 'main_pool', 'party_pool']) if (v[k] === undefined) out.push({ where: join(at, k), problem: 'is required' });
      for (const [k, x] of Object.entries(v)) {
        const c = PRESET_KEYS[k];
        if (c) c(x, join(at, k), out);
        // A cap value (casting.json `caps` names it).
        else nullable(num({ min: 0, max: 12, int: true }))(x, join(at, k), out);
      }
    }, { key: PRESET_ID, keyHint: 'preset ids use lowercase letters, digits and _', max: 40 }),
    generation_config: generationConfig,
    relationships: any,
    visual_dimensions: obj({ recognition_rule: text() }, [], { open: true }),
    examples: any,
  },
  ['archetypes', 'presets', 'generation_config'],
);

const memberSelector = obj({
  ids_any: ids(),
  exclude_ids: ids(),
  roles_any: arr(str({ oneOf: ['main', 'party', 'world'] })),
  ages_any: arr(str({ oneOf: ['adult', 'child', 'teen', 'nonhuman'] })),
  functions_any: arr(text(40), { max: 20 }),
  categories_any: arr(str({ oneOf: ['main', 'party', 'world'] })),
  species_any: arr(text(60), { max: 40 }),
  signature_families_any: arr(text(80), { max: 40 }),
  relationships_any: arr(text(60), { max: 20 }),
  flags_all: arr(str({ max: 40, pattern: /^[a-z][a-z0-9_]*$/ }), { max: 5 }),
});
const castingFile = obj({
  seed_namespace: str({ max: 40, pattern: /^[a-z][a-z0-9-]*$/ }),
  age_defaults: obj({ child: ids(), teen: ids(), nonhuman: ids() }),
  world_pools: rec(ids(100), { key: PRESET_ID }),
  member_overrides: arr(obj({ main: id, member: id, preset: presetId, role: str({ oneOf: ['main', 'party', 'world'] }), set: rec(any) }, ['set']), { max: 100 }),
  dependencies: arr(obj({ rule: str({ max: 40, pattern: /^[a-z][a-z0-9_]*$/ }), main: id, supporter: memberSelector, or_field: str({ max: 40, pattern: /^[a-z][a-z0-9_]*$/ }), message: text() }, ['rule', 'main', 'supporter', 'message']), { max: 100 }),
  caps: arr(
    obj(
      {
        rule: str({ max: 40, pattern: /^[a-z][a-z0-9_]*$/ }),
        count: obj({ ids_any: ids(), ids_in: text(60), species_in: text(60), species_contains: arr(text(40), { max: 20 }), relationships_any: arr(text(60), { max: 20 }) }),
        message: text(),
        coverage: str({ max: 40, pattern: /^[a-z][a-z0-9_]*$/ }),
      },
      ['rule', 'count', 'message'],
    ),
    { max: 20 },
  ),
  preset_weights: rec(num({ min: 0, max: 100 }), { key: PRESET_ID }),
  preset_notes: rec(obj({ note: text(), for_author: bool }, ['note']), { key: PRESET_ID }),
  retired_archetypes: ids(),
  editorial_notes: arr(
    obj(
      {
        note: text(),
        when: either(obj({ count: memberSelector, atLeast: num({ min: 1, max: 20, int: true }), distinct: bool }, ['count', 'atLeast']), obj({ preset_any: arr(presetId, { min: 1, max: 40 }) }, ['preset_any'])),
      },
      ['note'],
    ),
    { max: 50 },
  ),
  on_page: obj({ companions: num({ min: 0, max: 6, int: true }), contacts: num({ min: 0, max: 4, int: true }) }, ['companions', 'contacts']),
  cooldowns: obj(Object.fromEntries(Object.keys(DEFAULT_COOLDOWNS).map((k) => [k, num({ min: 0, max: MAX_COOLDOWN, int: true })]))),
  generation_note: text(),
  style_by_era: rec(str({ max: 40, pattern: /^[a-z0-9][a-z0-9-]*$/ }), { key: /^[a-z][a-z0-9-]*$/, keyHint: 'eras are short lowercase words', max: 12 }),
  match_lead_era: bool,
  meme_offer: str({ oneOf: ['uniform', 'weighted'] }),
});

const settingsFile = obj(
  {
    settings: arr(
      obj(
        {
          id: str({ max: 20, pattern: SETTING_ID, patternHint: 'use 2–20 lowercase letters' }),
          label: text(80),
          examples: texts(8, 120),
          words: words(),
        },
        ['id', 'label', 'examples', 'words'],
      ),
      { min: 1, max: 40 },
    ),
    officeParody: obj({ places: words(), jokes: words() }, ['places', 'jokes']),
  },
  ['settings'],
);

const staple = obj(
  {
    id: trope,
    name: text(SHORT),
    what: text(),
    cues: texts(10, 300),
    jokeHandles: texts(10, 300),
    topics: words(40),
    offered: bool,
    series: texts(40, SHORT),
    sources: texts(30, 600),
    suits: texts(20, SHORT),
  },
  ['id', 'name', 'what', 'cues', 'jokeHandles', 'series', 'sources'],
);
const meme = obj(
  {
    id: trope,
    name: text(SHORT),
    allusion: text(),
    cues: texts(10, 300),
    series: text(SHORT),
    evidence: obj({ tier: text(60), url }, ['tier', 'url']),
    suits: ids(60),
    requires: arr(text(60), { max: 10 }),
    priority: num({ min: 0, max: 100 }),
  },
  ['id', 'name', 'allusion', 'series', 'evidence', 'suits'],
);
const presentationFile = obj(
  {
    bases: rec(obj({ bodyNote: text(300), flagSpeciesWords: bool }), { max: 20 }),
    speciesWords: words(),
    archetypes: rec(
      obj(
        {
          base: text(60),
          presentation: text(),
          notOnPage: texts(20, 300),
          look: text(),
          core: text(),
          variants: texts(12),
          confidence: str({ oneOf: ['high', 'medium', 'low'] }),
          sources: texts(20, 600),
        },
        ['base', 'presentation', 'notOnPage', 'confidence', 'sources'],
      ),
      { key: PACKAGE_ID, max: 300 },
    ),
  },
  ['bases', 'archetypes'],
);
const sceneSelector = obj({ ids_any: ids(), categories_any: arr(str({ oneOf: ['main', 'party', 'world'] })), functions_any: arr(text(40), { max: 20 }), species_any: arr(text(60), { max: 40 }), signature_families_any: arr(text(80), { max: 40 }), exclude_ids: ids() });
const scene = obj(
  {
    id,
    title: text(SHORT),
    meme: text(),
    use: text(),
    focus_archetype_id: id,
    focus_category: text(20),
    family: text(80),
    tier: num({ min: 0, max: 5 }),
    cast: obj(
      {
        slots: arr(obj({ slot: str({ max: 40, pattern: /^[a-z][a-z0-9_]*$/ }), description: text(), selector: sceneSelector, optional: bool }, ['slot', 'description', 'selector']), { min: 1, max: 8 }),
        min_characters: num({ min: 0, max: 12, int: true }),
        max_characters: num({ min: 0, max: 12, int: true }),
        distinct_instances: bool,
      },
      ['slots', 'min_characters', 'max_characters'],
    ),
    conditions: obj(
      { world_rules_all: arr(text(60), { max: 10 }), relationships_all: arr(obj({ a: text(40), b: text(40), any_of: arr(text(60), { max: 10 }) }, ['a', 'b', 'any_of']), { max: 10 }), adults_only_slots: arr(text(40), { max: 8 }) },
      ['world_rules_all', 'relationships_all', 'adults_only_slots'],
    ),
    priority: obj({ score: num({ min: 0, max: 100 }) }, ['score'], { open: true }),
    joke_topics: arr(text(60), { max: 20 }),
    keywords: arr(text(80), { max: 30 }),
    props: arr(text(120), { max: 20 }),
    setting: text(SHORT),
    gag_mechanism: text(),
    pattern_kind: text(80),
  },
  ['id', 'title', 'meme', 'use', 'focus_archetype_id', 'family', 'tier', 'cast', 'conditions', 'priority'],
);
const premisesFile = rec(obj({ label: text(SHORT), premise: text() }, ['label', 'premise']), { key: PACKAGE_ID, max: 2000 });

const FILE_CHECKS: Record<PackageFileName, Check> = {
  'archetypes.json': archetypesFile,
  'casting.json': castingFile,
  'settings.json': settingsFile,
  'staples.json': arr(staple, { min: 1, max: 200 }),
  'memes.json': arr(meme, { min: 1, max: 500 }),
  'presentation.json': presentationFile,
  'scenes.json': arr(scene, { min: 1, max: 2000 }),
  'scene-premises.json': premisesFile,
};

/** Page-facing text, by file: these fields may not name a franchise. */
function pageTexts(pkg: GenrePackage): [string, string][] {
  const out: [string, string][] = [];
  const add = (where: string, xs: unknown[]) => xs.forEach((x, i) => typeof x === 'string' && out.push([xs.length > 1 ? `${where}[${i}]` : where, x]));
  pkg.archetypes?.archetypes.forEach((a, i) => {
    for (const k of ['title', 'core', 'look', 'engine', 'kit'] as const) add(`archetypes.json: archetypes[${i}].${k}`, [a[k]]);
    add(`archetypes.json: archetypes[${i}].variants`, a.variants ?? []);
  });
  pkg.staples?.forEach((s, i) => {
    for (const k of ['name', 'what'] as const) add(`staples.json: [${i}].${k}`, [s[k]]);
    add(`staples.json: [${i}].cues`, s.cues ?? []);
    add(`staples.json: [${i}].jokeHandles`, s.jokeHandles ?? []);
  });
  pkg.memes?.forEach((m, i) => {
    for (const k of ['name', 'allusion'] as const) add(`memes.json: [${i}].${k}`, [m[k]]);
    add(`memes.json: [${i}].cues`, m.cues ?? []);
  });
  pkg.settings?.settings.forEach((s, i) => add(`settings.json: settings[${i}].examples`, [s.label, ...s.examples]));
  for (const [aid, p] of Object.entries(pkg.presentation?.archetypes ?? {})) add(`presentation.json: archetypes.${aid}.presentation`, [p.presentation, p.look, p.core, ...(p.variants ?? [])]);
  for (const [sid, p] of Object.entries(pkg.premises ?? {})) add(`scene-premises.json: ${sid}`, [p.label, p.premise]);
  return out;
}

/** Ids a file uses must be ids the package defines. */
function integrity(pkg: GenrePackage, out: PackageProblem[]): void {
  const guide = pkg.archetypes;
  const known = new Set((guide?.archetypes ?? []).map((a) => a.id));
  const presets = new Set(Object.keys(guide?.presets ?? {}));
  const bad = (where: string, problem: string) => out.push({ where, problem });
  const need = (where: string, xs: readonly unknown[] | undefined, what = 'archetype') => {
    if (!xs?.length) return;
    if (!guide) return bad(where, `names ${what}s, but the package has no archetypes.json`);
    for (const x of xs ?? []) if (typeof x === 'string' && !(what === 'preset' ? presets : known).has(x)) bad(where, `"${x}" isn't a ${what} in archetypes.json`);
  };
  if (guide) {
    const seen = new Set<string>();
    guide.archetypes.forEach((a, i) => {
      if (seen.has(a.id)) bad(`archetypes.json: archetypes[${i}].id`, `"${a.id}" repeats`);
      seen.add(a.id);
      need(`archetypes.json: archetypes[${i}].preset_eligibility`, a.preset_eligibility, 'preset');
    });
    for (const [name, p] of Object.entries(guide.presets)) {
      const at = `archetypes.json: presets.${name}`;
      need(`${at}.main_pool`, p.main_pool);
      need(`${at}.party_pool`, p.party_pool);
      need(`${at}.world_pool`, p.world_pool);
      for (const [main, xs] of Object.entries(p.fixed_support_by_main ?? {})) need(`${at}.fixed_support_by_main.${main}`, [main, ...xs]);
    }
    const cfg = guide.generation_config;
    for (const k of ['child_default_ids', 'teen_default_ids', 'nonhuman_default_ids', 'familiar_ids', 'nonromantic_ids', 'mascot_ids', 'world_pool'] as const) need(`archetypes.json: generation_config.${k}`, cfg[k] as string[] | undefined);
    for (const k of ['mechanism_by_id', 'age_group_by_id', 'relationship_by_id', 'fixed_instance_overrides_by_main'] as const) need(`archetypes.json: generation_config.${k}`, Object.keys((cfg[k] as object | undefined) ?? {}));
  }
  const rules = pkg.casting;
  if (rules) {
    const at = 'casting.json';
    if (rules.age_defaults) for (const [k, xs] of Object.entries(rules.age_defaults)) need(`${at}: age_defaults.${k}`, xs);
    for (const [p, xs] of Object.entries(rules.world_pools ?? {})) {
      need(`${at}: world_pools.${p}`, [p], 'preset');
      need(`${at}: world_pools.${p}`, xs);
    }
    rules.member_overrides?.forEach((o, i) => {
      need(`${at}: member_overrides[${i}]`, [o.main, o.member].filter(Boolean));
      if (o.preset) need(`${at}: member_overrides[${i}].preset`, [o.preset], 'preset');
    });
    rules.dependencies?.forEach((d, i) => need(`${at}: dependencies[${i}]`, [d.main, ...(d.supporter.ids_any ?? [])]));
    rules.caps?.forEach((c, i) => {
      need(`${at}: caps[${i}].count.ids_any`, c.count.ids_any);
      for (const k of ['ids_in', 'species_in'] as const)
        if (c.count[k] && guide && !Array.isArray(guide.generation_config[c.count[k]!])) bad(`${at}: caps[${i}].count.${k}`, `"${c.count[k]}" isn't a list in archetypes.json generation_config`);
    });
    need(`${at}: preset_weights`, Object.keys(rules.preset_weights ?? {}), 'preset');
    need(`${at}: preset_notes`, Object.keys(rules.preset_notes ?? {}), 'preset');
    need(`${at}: retired_archetypes`, rules.retired_archetypes);
    rules.editorial_notes?.forEach((n, i) => {
      if (n.when && 'count' in n.when) need(`${at}: editorial_notes[${i}].when`, n.when.count.ids_any);
      if (n.when && 'preset_any' in n.when) need(`${at}: editorial_notes[${i}].when`, n.when.preset_any, 'preset');
    });
    if (rules.style_by_era) {
      for (const [era, style] of Object.entries(rules.style_by_era))
        if (!styleById(style)) bad(`${at}: style_by_era.${era}`, `"${style}" isn't a Tracetoon style id (references/styles.md)`);
      // Every lead a comic can cast needs an era with a style.
      const retired = new Set(rules.retired_archetypes ?? []);
      const leads = new Set(Object.values(guide?.presets ?? {}).flatMap((p) => p.main_pool).filter((a) => !retired.has(a)));
      for (const a of guide?.archetypes ?? [])
        if (leads.has(a.id) && !(a.era && rules.style_by_era[a.era]))
          bad(`archetypes.json: ${a.id}.era`, a.era ? `"${a.era}" has no style in casting.json style_by_era` : 'is required: it leads comics and casting.json maps eras to styles');
    }
    if (guide && Object.keys(guide.presets).every((p) => guide.presets[p]!.main_pool.every((a) => (rules.retired_archetypes ?? []).includes(a))))
      bad(`${at}: retired_archetypes`, 'retires every preset; a comic needs at least one preset it can cast');
  }
  if (rules && !guide) bad('casting.json', 'needs archetypes.json: it is the cast generator’s rules');
  if (guide && pkg.memes) pkg.memes.forEach((m, i) => need(`memes.json: [${i}].suits`, m.suits));
  if (pkg.presentation) {
    const bases = new Set(Object.keys(pkg.presentation.bases));
    for (const [aid, p] of Object.entries(pkg.presentation.archetypes)) {
      need(`presentation.json: archetypes.${aid}`, [aid]);
      if (!bases.has(p.base)) bad(`presentation.json: archetypes.${aid}.base`, `"${p.base}" isn't one of bases (${[...bases].join(', ')})`);
    }
  }
  if (pkg.scenes) {
    if (!pkg.premises) bad('scenes.json', 'needs scene-premises.json: a pitch shows the author its premise');
    const seen = new Set<string>();
    pkg.scenes.forEach((s, i) => {
      if (seen.has(s.id)) bad(`scenes.json: [${i}].id`, `"${s.id}" repeats`);
      seen.add(s.id);
      need(`scenes.json: [${i}]`, [s.focus_archetype_id, ...s.cast.slots.flatMap((x) => [...(x.selector.ids_any ?? []), ...(x.selector.exclude_ids ?? [])])]);
    });
  }
  const repeats = (file: string, xs: { id: string }[] | undefined) => {
    const seen = new Set<string>();
    xs?.forEach((x, i) => {
      if (seen.has(x.id)) bad(`${file}: [${i}].id`, `"${x.id}" repeats`);
      seen.add(x.id);
    });
  };
  repeats('staples.json', pkg.staples);
  repeats('memes.json', pkg.memes);
  repeats('settings.json', pkg.settings?.settings);
  const both = new Set((pkg.staples ?? []).map((s) => s.id));
  pkg.memes?.forEach((m, i) => both.has(m.id) && bad(`memes.json: [${i}].id`, `"${m.id}" is also a staple id; staple and meme ids must differ`));
}

/**
 * Validates a package's parsed data files. `files` maps file names to parsed
 * JSON (and `sizes` to their byte counts, when read from disk). Returns the
 * package when it has no errors (warnings are fine).
 */
export function validatePackage(files: Partial<Record<PackageFileName, unknown>>, sizes: Partial<Record<PackageFileName, number>> = {}): { pkg?: GenrePackage; problems: PackageProblem[] } {
  const problems: PackageProblem[] = [];
  let total = 0;
  for (const [name, value] of Object.entries(files) as [PackageFileName, unknown][]) {
    if (!FILE_CHECKS[name]) {
      problems.push({ where: name, problem: `isn't a genre package file; use ${Object.keys(FILE_CHECKS).join(', ')}` });
      continue;
    }
    const bytes = sizes[name] ?? JSON.stringify(value).length;
    total += bytes;
    if (bytes > MAX_FILE_BYTES) problems.push({ where: name, problem: `is ${bytes} bytes; keep each file under ${MAX_FILE_BYTES}` });
    else problems.push(...validateFile(name, value));
  }
  if (total > MAX_PACKAGE_BYTES) problems.push({ where: 'package', problem: `is ${total} bytes; keep a package under ${MAX_PACKAGE_BYTES}` });
  if (problems.some((p) => p.severity !== 'warning')) return { problems: capped(problems) };
  const pkg = Object.fromEntries(Object.entries(files).map(([name, value]) => [PACKAGE_FILES[name as PackageFileName], value])) as GenrePackage;
  integrity(pkg, problems);
  for (const [where, s] of pageTexts(pkg)) {
    const hit = FRANCHISE_NAMES.exec(s);
    if (hit) problems.push({ where, problem: `"${hit[0]}" names a specific work's character, ship or trademark; generalize to the archetype`, severity: 'warning' });
  }
  return problems.some((p) => p.severity !== 'warning') ? { problems: capped(problems) } : { pkg, problems: capped(problems) };
}

/** A broken file can produce thousands of problems; the first few hundred are enough to fix it. */
const capped = (problems: PackageProblem[]) => problems.slice(0, 200);

/** Validates one file on its own, prefixing problems with its name. */
export function validateFile(name: PackageFileName, value: unknown): PackageProblem[] {
  const out: PackageProblem[] = [];
  FILE_CHECKS[name](value, '', out);
  return out.map((p) => ({ ...p, where: p.where ? `${name}: ${p.where}` : name }));
}
