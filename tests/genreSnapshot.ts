/**
 * The genre pipeline's observable behaviour, as hashes: genre options (casts,
 * settings, trope offers, pitches, meme lists, layouts), comic-check problems,
 * image prompts and the brainstorm's judge prompt and pick, over fixed seeds,
 * histories and PR texts. tests/fixtures/genre-engine-snapshot.json was
 * recorded from the isekai code before it became the shared genre engine and
 * data-only genre packages; tests/genre-engine-snapshot.test.ts rebuilds the
 * same inputs and must match. Regenerate it only for an intended change:
 * UPDATE_SNAPSHOT=1 bun test tests/genre-engine-snapshot.test.ts
 */
import { createHash } from 'node:crypto';

/** JSON with sorted keys and no undefined values, so key order never matters. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : canonical(x))).join(',')}]`;
  if (v && typeof v === 'object')
    return `{${Object.keys(v)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  return JSON.stringify(v);
}

export const digest = (v: unknown) => createHash('sha256').update(canonical(v)).digest('hex').slice(0, 20);

/** A genre option as recorded: the generated cast under its old name, without the brainstorm's audience. */
export function recordedOption(o: unknown): unknown {
  if (!o || typeof o !== 'object') return o;
  const { generatedCast, isekaiCast, audience: _audience, ...rest } = o as Record<string, unknown>;
  const cast = generatedCast ?? isekaiCast;
  return { ...rest, ...(cast ? { isekaiCast: cast } : {}) };
}

/** A genre as recorded: its manifest fields, and whether it casts from an archetype guide. */
export function recordedGenre(g: Record<string, unknown>): unknown {
  const keep = ['id', 'name', 'setting', 'archetypes', 'props', 'jokeHooks', 'styles', 'notes', 'brainstorm', 'memes', 'diverseCast', 'leads', 'cast', 'styleMix', 'settingChoice', 'settingFree', 'tropes'];
  const out: Record<string, unknown> = Object.fromEntries(keep.filter((k) => g[k] !== undefined).map((k) => [k, g[k]]));
  out.generated = !!(g.isekai || (g.package as { archetypes?: unknown } | undefined)?.archetypes);
  return out;
}
