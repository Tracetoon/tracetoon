/**
 * What one genre offers one comic (a `genreOptions` entry in context.json).
 * One builder for every genre: a package with an archetype guide gets a
 * generated cast, an assigned setting, a trope offer and (with scenes, and
 * `brainstorm` on) pitches; a simpler genre gets its persona and meme offers.
 * Every comic gets an assigned layout.
 */
import { castOffer, diverseHint, leadPick, withLead, withRequired } from '../casting.ts';
import { layoutPick } from '../layouts.ts';
import { memeOffer, stylePick } from '../memes.ts';
import { DEFAULT_AUDIENCE, drawPitches, memeChoices } from './brainstorm.ts';
import { restedCast } from './cast.ts';
import { engineFor, type CompiledSetting } from './engine.ts';
import { settingOffer, settingPick } from './settings.ts';
import { tropeOffer } from './tropes.ts';
import type { Cooldown, Genre, GenreOption } from './types.ts';

export interface OptionInputs {
  seed?: string;
  /** Plain genres: memes recent comics used. */
  recentMemes?: string[];
  /** Plain genres: lead personas of recent comics. */
  recentLeads?: string[];
  /** Generated casts: presets of this genre's recent comics, newest first. */
  recentPresets?: string[];
  /** Generated casts: this genre's rotation state. */
  cooldown?: Cooldown;
  /** Layout signatures of recent comics, newest first. */
  recentLayouts?: string[][];
  /** This genre's settings in the repo's recent comics, newest first (undefined for other comics). */
  recentSettings?: (string | undefined)[];
  /** The PR's title, description, commits and paths, so staples can match the change. */
  prText?: string;
}

export function genreOption(g: Genre, i: OptionInputs = {}): GenreOption {
  const { id, name, setting, archetypes, props, jokeHooks, notes } = g;
  const seed = i.seed ?? '';
  const s = `${seed}\0${id}`;
  const assignedLayout = layoutPick(s, i.recentLayouts ?? []);
  const style = stylePick(g.styleMix, s);
  const engine = engineFor(g);
  const base = { id, name, setting, archetypes, props, jokeHooks, ...(notes ? { notes } : {}) };
  if (engine?.guide) {
    const cooldown = i.cooldown;
    const crew = restedCast(engine, s, i.recentPresets ?? [], [...(cooldown?.characters ?? []), ...(cooldown?.leads ?? [])]);
    // Without a style mix, the lead's era picks the style: the look of the works the cast is modelled on.
    const eraStyle = style ? undefined : engine.rules.style_by_era?.[engine.archetypes[crew.lead.archetype]?.era ?? ''];
    const members = [crew.lead, ...crew.companions, ...crew.contacts];
    const tropes = g.tropes === false ? undefined : tropeOffer(engine, members.map((m) => m.title), s, cooldown, i.prText ?? '', { castIds: members.map((m) => m.archetype) });
    // Assigned, or (settings: choose) three distinct fresh settings to pick from, or (settings: free) none.
    const offer: CompiledSetting[] = [];
    for (let k = 0; g.settingChoice && engine.settings.length && offer.length < 3 && k < 30; k++) {
      const w = settingPick(engine, `${s}\0offer ${k}`, i.recentSettings, offer.map((o) => o.id));
      if (!offer.some((o) => o.id === w.id)) offer.push(w);
    }
    const placing = g.settingFree
      ? engine.officePlace
        ? { adventureOnly: true as const }
        : {}
      : !engine.settings.length
        ? {}
        : g.settingChoice
          ? { settingOffer: offer.map(settingOffer) }
          : { assignedSetting: settingOffer(settingPick(engine, s, i.recentSettings)) };
    const assigned = style ?? eraStyle;
    const extras = { ...(tropes?.length ? { tropeOffer: tropes } : {}), ...placing, ...(assigned ? { assignedStyle: assigned } : {}) };
    if (g.brainstorm === false || !engine.scenes.length) return { ...base, generatedCast: crew, assignedLayout, ...extras };
    const pitches = drawPitches(engine, crew, s, cooldown);
    return {
      ...base,
      generatedCast: crew,
      pitches,
      memeList: memeChoices(engine, pitches, s, cooldown),
      audience: g.audience ?? DEFAULT_AUDIENCE,
      assignedLayout,
      ...extras,
    };
  }
  const plain = castOffer(g.cast, s);
  // A side-only comic's required archetype is a side character or a nemesis.
  const pool = plain?.kind === 'side-only' ? g.diverseCast?.filter((p) => p.role === 'side' || p.role === 'nemesis') : g.diverseCast;
  const hint = diverseHint(pool, s);
  const lead = leadPick(g.leads, s, i.recentLeads ?? []);
  const withHint = plain && hint ? withRequired(plain, hint) : plain;
  const offer = withHint && lead ? withLead(withHint, lead) : withHint;
  const memePicks = memeOffer(g.memes, s, {
    recent: i.recentMemes ?? [],
    ...(offer ? { roles: [...new Set(offer.personas.map((p) => p.role))] } : {}),
  });
  return {
    ...base,
    // With an offer the author sees only the offered personas, not the roster.
    archetypes: offer ? offer.personas.map((p) => p.name) : archetypes,
    ...(notes ? { notes } : {}),
    ...(offer ? { castOffer: offer } : {}),
    ...(memePicks ? { memeOffer: memePicks } : {}),
    ...(style ? { assignedStyle: style } : {}),
    assignedLayout,
    ...(hint && !offer ? { requiredCast: hint } : {}),
    ...(lead && !offer ? { lead } : {}),
  };
}
