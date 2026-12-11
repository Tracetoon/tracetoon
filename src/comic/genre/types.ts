/**
 * The shapes of a genre and of a genre package's data files. A genre package
 * is data only (Markdown and JSON); everything that acts on it lives in the
 * genre engine beside this file (src/comic/genre/), shared by every genre.
 */
import type { CastOffer, CastPersona } from '../casting.ts';
import type { Meme } from '../memes.ts';

export const MAX_GENRE_CHARS = 40;

/** Ids inside a package (archetypes, scenes, staples, memes): safe to record in PR metadata. */
export const PACKAGE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
/** Preset ids. */
export const PRESET_ID = /^[a-z][a-z0-9_]{0,39}$/;
/** Setting ids, as comic summaries record them. */
export const SETTING_ID = /^[a-z]{2,20}$/;

// ---- archetypes.json: the archetype guide -------------------------------------------

export interface Anchor {
  series: string;
  characters?: string[];
  connection?: string;
  evidence_urls?: string[];
  source_ids?: string[];
}

export interface Archetype {
  id: string;
  title: string;
  category: 'main' | 'party' | 'world';
  core: string;
  look: string;
  engine: string;
  kit: string;
  variants: string[];
  default_species: string;
  functions: string[];
  signature_family: string;
  age_presentation: string;
  romance_default: string;
  preset_eligibility: string[];
  recurrence?: string;
  genre_lanes?: string[];
  anchors?: Anchor[];
  premise_cost?: number;
  pairs_well?: string[];
  avoid_redundancy?: string;
  source_ids?: string[];
  design_status?: string;
  identity_notes?: Record<string, string>;
  /** The era of the works it is modelled on (e.g. classic, modern, anime): picks the comic's style when it leads (casting.json `style_by_era`). */
  era?: string;
}

export interface Preset {
  label: string;
  scope: string;
  main_pool: string[];
  party_pool: string[];
  support_count?: number | [number, number] | { min: number; max: number };
  minmax?: [number, number];
  fixed_support_by_main?: Record<string, string[]>;
  required_functions?: string[];
  novelty_budget?: number | null;
  allow_repeated_signature?: boolean;
  romance_mode?: string;
  sustain_plan?: string;
  world_pool?: string[];
  /** Caps named in casting.json `caps` (e.g. `elf_cap`, `mascot_cap`): null or absent means none. */
  [cap: string]: unknown;
}

/** The guide's generation config: id lists and per-id defaults the cast generator reads. */
export interface GenerationConfig {
  mechanism_by_id?: Record<string, string>;
  age_group_by_id?: Record<string, string>;
  relationship_by_id?: Record<string, string>;
  fixed_instance_overrides_by_main?: Record<string, Record<string, Record<string, unknown>>>;
  child_default_ids?: string[];
  teen_default_ids?: string[];
  nonhuman_default_ids?: string[];
  familiar_ids?: string[];
  nonromantic_ids?: string[];
  mascot_ids?: string[];
  world_pool?: string[];
  world_pool_by_preset?: Record<string, string[]>;
  /** Any other id list (e.g. `elf_species`) a cap can name. */
  [key: string]: unknown;
}

export interface ArchetypeGuide {
  archetypes: Archetype[];
  presets: Record<string, Preset>;
  generation_config: GenerationConfig;
  visual_dimensions?: { recognition_rule?: string; [key: string]: unknown };
  [key: string]: unknown;
}

// ---- casting.json: the rules the cast generator applies --------------------------------

/**
 * Which cast members a rule is about. Within a key any listed value matches;
 * every key given must match.
 */
export interface MemberSelector {
  ids_any?: string[];
  exclude_ids?: string[];
  roles_any?: string[];
  ages_any?: string[];
  functions_any?: string[];
  categories_any?: string[];
  species_any?: string[];
  signature_families_any?: string[];
  relationships_any?: string[];
  /** Member fields that must be true (e.g. `willing_wielder`). */
  flags_all?: string[];
}

/** A member counts toward a cap when ANY of these holds. */
export interface CapCount {
  ids_any?: string[];
  /** The name of a generation_config id list (e.g. `mascot_ids`). */
  ids_in?: string;
  /** The name of a generation_config species list (e.g. `elf_species`). */
  species_in?: string;
  /** Species containing any of these (lowercase, spaces and hyphens as underscores). */
  species_contains?: string[];
  relationships_any?: string[];
}

export interface CastingRules {
  /** Prefix for this genre's seeds (defaults to the genre id). */
  seed_namespace?: string;
  /** Default present age groups, added to the guide's own lists. */
  age_defaults?: { child?: string[]; teen?: string[]; nonhuman?: string[] };
  /** World-contact pools by preset, used when the preset and guide give none. */
  world_pools?: Record<string, string[]>;
  /** Fields set on a generated member, in order: for a lead/member pair, or a preset/role. */
  member_overrides?: { main?: string; member?: string; preset?: string; role?: string; set: Record<string, unknown> }[];
  /** A lead that can't work alone: some supporter must match, or the lead or cast declares `or_field`. */
  dependencies?: { rule: string; main: string; supporter: MemberSelector; or_field?: string; message: string }[];
  /** Editorial caps: the preset's `rule` value caps the members `count` matches. `{cap}` and `{count}` fill the message. */
  caps?: { rule: string; count: CapCount; message: string; coverage?: string }[];
  /** Preset weights (default 1). */
  preset_weights?: Record<string, number>;
  /** A note per preset kept on its generated casts; `for_author: false` keeps it off the comic packet. */
  preset_notes?: Record<string, { note: string; for_author?: boolean }>;
  /** Archetypes comics never cast; presets only they could lead retire too. */
  retired_archetypes?: string[];
  /** Notes for the author about a generated cast, each shown when its condition holds. */
  editorial_notes?: { when?: NoteCondition; note: string }[];
  /** On the page: the lead plus at most this many companions and contacts. */
  on_page?: { companions: number; contacts: number };
  /** Rotation windows, in comics. */
  cooldowns?: Partial<Cooldowns>;
  /** The note every generated cast carries. */
  generation_note?: string;
  /** The comic's style, by the lead archetype's `era` (style ids from styles.ts); a genre `styleMix` takes precedence. */
  style_by_era?: Record<string, string>;
  /**
   * Cast companions and contacts from the lead's era first, so the era's look (style_by_era)
   * matches every character and machine on the page; other eras only fill what it can't.
   */
  match_lead_era?: boolean;
  /** How the trope offer picks its meme: `uniform` (default) or `weighted` by priority and by suiting the cast. */
  meme_offer?: 'uniform' | 'weighted';
}

export type NoteCondition =
  | { count: MemberSelector; atLeast: number; distinct?: boolean }
  | { preset_any: string[] };

export interface Cooldowns {
  /** A brainstorm scene used in the last N comics rests. */
  scenes: number;
  /** An archetype on the page in the last N comics rests (the lead included). */
  characters: number;
  /** A meme used in the last N comics rests. */
  memes: number;
  /** A lead archetype of the last N comics rests. */
  leads: number;
  /** A staple used in the last N comics rests. */
  staples: number;
  /** A setting used in the last N comics rests. */
  settings: number;
  /** A preset used in the last N comics rests. */
  presets: number;
}

// ---- settings.json ----------------------------------------------------------------------

export interface Setting {
  id: string;
  label: string;
  /** Example spots, for the author. */
  examples: string[];
  /** A `place` is in this setting when it names one of these (words.ts syntax). */
  words: string[];
}

export interface SettingsFile {
  settings: Setting[];
  /** Words for office-like places and office-parody jokes; the check refuses both. */
  officeParody?: { places: string[]; jokes: string[] };
}

// ---- staples.json, memes.json -------------------------------------------------------

/** A recurring genre staple, each seen in at least 3 series. */
export interface Staple {
  id: string;
  name: string;
  what: string;
  /** What an artist draws so it reads at a glance. */
  cues: string[];
  /** Ways it turns into a joke. */
  jokeHandles: string[];
  /** Words a PR uses when this staple suits its change (words.ts syntax). */
  topics?: string[];
  /** false: kept in the research, never offered. */
  offered?: boolean;
  /** Where it appears: for judges and write-ups, never the page. */
  series: string[];
  sources: string[];
  /** Roles it fits, matched against cast members' archetype titles. */
  suits?: string[];
}

/** A documented fan meme. */
export interface TropeMeme {
  id: string;
  name: string;
  /** How to evoke it on the page without naming the work. */
  allusion: string;
  /** The work it comes from: for judges and write-ups, never the page. */
  series: string;
  evidence: { tier: string; url: string };
  /** What a reader needs to see to recognise it. */
  cues?: string[];
  /** Archetypes it suits. */
  suits: string[];
  /** World rules the comic must already have for it to work. */
  requires?: string[];
  /** How widely known, 0–100. */
  priority?: number;
}

// ---- presentation.json ------------------------------------------------------------------

export interface Presentation {
  /** A base listed in presentation.json `bases`. */
  base: string;
  /** Visible attributes on the base body, as design facts. */
  presentation: string;
  /** What an image model must not add. */
  notOnPage: string[];
  /** The recipe's look, corrected where it claimed what the sources don't show. */
  look?: string;
  core?: string;
  variants?: string[];
  confidence: 'high' | 'medium' | 'low';
  sources: string[];
}

export interface PresentationFile {
  /** How each base body is drawn: a note the image prompt adds, and whether species words mislead the image model for it. */
  bases: Record<string, { bodyNote?: string; flagSpeciesWords?: boolean }>;
  /** Species words an image model draws as animal-headed creatures (words.ts syntax). */
  speciesWords?: string[];
  archetypes: Record<string, Presentation>;
}

// ---- scenes.json, scene-premises.json: the brainstorm's scenarios ------------------------

export interface SceneSelector {
  ids_any?: string[];
  categories_any?: string[];
  functions_any?: string[];
  species_any?: string[];
  signature_families_any?: string[];
  exclude_ids?: string[];
}

export interface SceneSlot {
  slot: string;
  description: string;
  selector: SceneSelector;
  optional?: boolean;
}

export interface Scene {
  id: string;
  title: string;
  meme: string;
  use: string;
  focus_archetype_id: string;
  focus_category?: string;
  family: string;
  tier: number;
  cast: { slots: SceneSlot[]; min_characters: number; max_characters: number; distinct_instances?: boolean };
  conditions: { world_rules_all: string[]; relationships_all: { a: string; b: string; any_of: string[] }[]; adults_only_slots: string[] };
  priority: { score: number };
  joke_topics?: string[];
  keywords?: string[];
  props?: string[];
  setting?: string;
  gag_mechanism?: string;
  pattern_kind?: string;
  [key: string]: unknown;
}

export type ScenePremises = Record<string, { label: string; premise: string }>;

// ---- The package ------------------------------------------------------------------------

/** A genre package's data files, parsed and validated. Every one is optional. */
export interface GenrePackage {
  archetypes?: ArchetypeGuide;
  casting?: CastingRules;
  settings?: SettingsFile;
  staples?: Staple[];
  memes?: TropeMeme[];
  presentation?: PresentationFile;
  scenes?: Scene[];
  premises?: ScenePremises;
}

/** The data files a package folder may hold, by file name. */
export const PACKAGE_FILES = {
  'archetypes.json': 'archetypes',
  'casting.json': 'casting',
  'settings.json': 'settings',
  'staples.json': 'staples',
  'memes.json': 'memes',
  'presentation.json': 'presentation',
  'scenes.json': 'scenes',
  'scene-premises.json': 'premises',
} as const satisfies Record<string, keyof GenrePackage>;
export type PackageFileName = keyof typeof PACKAGE_FILES;
export const MANIFEST = 'genre.md';
/** The folder in a packaged build's assets (the skill's assets/) that holds the built-in genres. */
export const GENRE_ASSETS = 'genres';

// ---- A genre ------------------------------------------------------------------------------

export interface Genre {
  id: string;
  name: string;
  /** Where it happens. */
  setting: string;
  /** Stock character classes: archetypes, never a specific work's characters. */
  archetypes: string[];
  /** Surfaces in the scene that can carry the PR's real words. */
  props: string[];
  /** Genre beats that map well onto software moments. */
  jokeHooks: string[];
  /** Style ids (styles.ts) that suit it. */
  styles: string[];
  /** Extra direction for the comic author, from the manifest's body. */
  notes?: string;
  /** Who a brainstorm judge picks the most enjoyable idea for ("a long-time anime fantasy fan"). */
  audience?: string;
  /** A persona roster (casting.ts): each comic is offered five personas picked by seed. */
  cast?: CastPersona[];
  /** Diverse archetypes from the genre's own source works; about one comic in five must cast one. */
  diverseCast?: CastPersona[];
  /** Main characters; every comic gets one (casting.ts leadPick). */
  leads?: CastPersona[];
  /** Famous scenes, lines and tropes of the genre; each comic is offered three (memes.ts). */
  memes?: Meme[];
  /** Style weights; when present the host assigns each comic's style from them. */
  styleMix?: Record<string, number>;
  /** The package's data files. With an archetype guide, each comic's cast is generated from it. */
  package?: GenrePackage;
  /** The built-in genre whose data files this one reuses (manifest `extends`). */
  extends?: string;
  /** false: a brainstorming genre writes its comics directly, without the pitches, ideas and judge. */
  brainstorm?: boolean;
  /** true: the comic is offered three settings to choose from (`settingOffer`) instead of one assigned. */
  settingChoice?: boolean;
  /** true: the comic picks its own place (no assigned setting); office places and office parody still fail the check. */
  settingFree?: boolean;
  /** false: the comic is offered no genre staples or memes. */
  tropes?: boolean;
  /**
   * `ready`: a finished package (archetypes, presentation, memes, an enforced style) that
   * takes turns in the genre rotation. `backlog`: awaiting conversion; never assigned, but
   * a repo can still pin it. Absent (a user's or repo's genre): takes turns.
   */
  status?: 'ready' | 'backlog';
  /** How often it comes round in the rotation (default 1; 0.5 is about half as often). */
  weight?: number;
  /** Genre ids this one replaced: a pin or a past comic naming one counts as this genre. */
  replaces?: string[];
  /** Where it came from: shipped with Tracetoon, the user's genres folder, or the repo's. */
  source?: 'built-in' | 'user' | 'repo';
  /** The genre file or folder it was read from (user and repo genres). */
  path?: string;
}

/** A setting as the author sees it. */
export type SettingOffer = Pick<Setting, 'id' | 'label' | 'examples'>;

/** One generated cast member as the author sees it: the slot plus the guide's full recipe. */
export interface PacketMember {
  archetype: string;
  title: string;
  role: 'lead' | 'companion' | 'contact';
  ageGroup: string;
  relationship: string;
  /** The guide's species label, left out when an audited presentation describes the body instead. */
  species?: string;
  functions: string[];
  core: string;
  look: string;
  engine: string;
  kit: string;
  variants: string[];
  note?: string;
  /** How the archetype is drawn, checked against its sources: base body and visible traits. */
  presentation?: string;
  /** What the image must not add to this character. */
  notOnPage?: string[];
}

/** The generated cast in a comic packet. */
export interface GeneratedCast {
  preset: { id: string; label: string; scope: string; sustainPlan: string; requiredFunctions: string[] };
  lead: PacketMember;
  companions: PacketMember[];
  contacts: PacketMember[];
  notes: string[];
  recognitionRule: string;
  /** On the page: the lead, at most this many companions and contacts. */
  onPage: { companions: number; contacts: number };
}

/** Per-genre rotation state from the repo's comics. */
export interface Cooldown {
  /** Scene ids used in recent comics. */
  scenes: string[];
  /** Archetype ids on the page in recent comics. */
  characters: string[];
  /** Meme ids used in recent comics. */
  memes: string[];
  /** Lead archetypes of recent comics. */
  leads?: string[];
  /** Staple ids used in recent comics. */
  staples?: string[];
}

/** One entry of a comic's trope offer: a staple or a documented meme. */
export type TropeOffer =
  | { kind: 'staple'; id: string; name: string; what: string; cues: string[]; jokeHandles: string[] }
  | { kind: 'meme'; id: string; name: string; allusion: string; cues?: string[] };

export interface PitchPlayer {
  slot: string;
  description: string;
  archetype: string;
  title: string;
  role: 'lead' | 'companion' | 'contact';
  optional: boolean;
}

/** A scene with its punchline removed, and who in this cast plays it. */
export interface Pitch {
  id: string;
  label: string;
  premise: string;
  family: string;
  setting?: string;
  props?: string[];
  withLead: boolean;
  players: PitchPlayer[];
}

/** The one concrete thing from the PR every idea puts on the page, named before any idea. */
export interface GagAnchor {
  change: string;
  terms: string[];
}

export interface Idea {
  id: string;
  idea: string;
  shows: string;
  prLink: string;
  spark?: string;
  meme?: string;
  memeUse?: string;
}

export interface GagsFile {
  anchor: GagAnchor;
  ideas: Idea[];
}

export interface IdeaReading {
  id: string;
  recovered: string;
  note?: string;
}

export interface GagJudging {
  ideas: IdeaReading[];
  shortlist: string[];
}

export interface GagPick {
  idea: Idea;
  pitch?: Pitch;
  anchor: GagAnchor;
  rank: number;
  recovered: boolean;
  judged: (IdeaReading & { matched: boolean; rank: number })[];
}

export interface GenreOption {
  id: string;
  name: string;
  setting: string;
  archetypes: string[];
  props: string[];
  jokeHooks: string[];
  /** A user or repo genre's extra direction for the author. */
  notes?: string;
  /** The five personas this comic casts from, when the genre has a roster. */
  castOffer?: CastOffer;
  /** Three genre memes this comic may use, when the genre has a pool. */
  memeOffer?: Meme[];
  /** The style the host assigned this comic, when the genre has a style mix. */
  assignedStyle?: string;
  /** The tiled structure the host assigned this comic for each panel count (layouts.ts). */
  assignedLayout?: Record<string, string>;
  /** A diverse archetype this comic must cast, for a genre without a cast offer. */
  requiredCast?: CastPersona;
  /** This comic's main character, for a genre without a cast offer. */
  lead?: CastPersona;
  /** The cast generated from the genre's archetype guide for this comic. */
  generatedCast?: GeneratedCast;
  /** Three pitches drawn at random for this cast: a scene without its punchline, and who plays it. */
  pitches?: Pitch[];
  /** The memes this comic may attach to a gag where one fits. */
  memeList?: TropeMeme[];
  /** Who the brainstorm's judge picks for, with pitches. */
  audience?: string;
  /** Three staples or memes this comic may build on, optionally. */
  tropeOffer?: TropeOffer[];
  /** Where this comic happens: `place` is a spot in it, and `setting` records its id. */
  assignedSetting?: SettingOffer;
  /** Three settings this comic may choose from (genre `settings: choose`). */
  settingOffer?: SettingOffer[];
  /** No assigned setting, but no office places or office parody either (genre `settings: free`). */
  adventureOnly?: boolean;
  /** The gag the judge scored best, once picked (`tracetoon comic gags`). */
  pick?: GagPick;
}
