/**
 * The trope offer: three things a comic may build on, optionally. At least two
 * are genre staples (weighted toward staples that suit the cast and the PR's
 * change), then one documented fan meme; never a staple or meme on cooldown.
 */
import type { Engine } from './engine.ts';
import { seededRandom } from './random.ts';
import type { Cooldown, Staple, TropeMeme, TropeOffer } from './types.ts';

export const TROPE_OFFER = 3;
/** At least this many of the offer are staples. */
export const TROPE_STAPLES = 2;
/** A staple that suits a cast member, or the PR's change, is this many times as likely. */
const SUITS_WEIGHT = 3;

export const NO_COOLDOWN: Cooldown = { scenes: [], characters: [], memes: [] };

/**
 * A meme by weight (casting.json `meme_offer: weighted`): the better known
 * (priority, 0–100) and those that suit someone in this comic's cast are more
 * likely, so the offer leans to memes the cast can perform and fans know.
 */
function weightedMeme(memes: TropeMeme[], cast: Set<string>, r: number): TropeMeme | undefined {
  if (!memes.length) return undefined;
  const w = memes.map((m) => (0.25 + (m.priority ?? 50) / 100) * (m.suits.some((a) => cast.has(a)) ? SUITS_WEIGHT : 1));
  let x = r * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < memes.length; i++) if ((x -= w[i]!) < 0) return memes[i];
  return memes[memes.length - 1];
}

const suitsCast = (st: Staple, titles: string[]) =>
  (st.suits ?? []).some((role) => {
    const words = role.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
    return titles.some((t) => words.some((w) => t.includes(w)));
  });

/** Whether a staple's topics match the PR's title, description, commits or paths. */
export function stapleSuitsPr(engine: Engine, id: string, prText: string): boolean {
  return !!prText && !!engine.stapleTopics.get(id)?.test(prText);
}

export function tropeOffer(
  engine: Engine,
  castTitles: string[],
  seed: string,
  cooldown: Cooldown = NO_COOLDOWN,
  prText = '',
  pools: { staples?: Staple[]; memes?: TropeMeme[]; castIds?: string[] } = {},
): TropeOffer[] {
  const staples = pools.staples ?? engine.staples;
  const memes = pools.memes ?? engine.memes;
  const titles = castTitles.map((t) => t.toLowerCase());
  const restingStaples = new Set(cooldown.staples ?? []);
  const spent = new Set(cooldown.memes);
  const random = seededRandom(`${seed}\0tropes`);
  const pool = staples
    .filter((s) => !restingStaples.has(s.id) && s.offered !== false)
    .map((s) => ({ s, w: (suitsCast(s, titles) ? SUITS_WEIGHT : 1) * (stapleSuitsPr(engine, s.id, prText) ? SUITS_WEIGHT : 1), r: random() }));
  const picked: Staple[] = [];
  while (picked.length < TROPE_STAPLES && pool.length) {
    const total = pool.reduce((a, x) => a + x.w, 0);
    let x = random() * total;
    let i = 0;
    while (i < pool.length - 1 && (x -= pool[i]!.w) >= 0) i++;
    picked.push(pool.splice(i, 1)[0]!.s);
  }
  const out: TropeOffer[] = picked.map((s) => ({ kind: 'staple', id: s.id, name: s.name, what: s.what, cues: s.cues, jokeHandles: s.jokeHandles }));
  const freshMemes = memes.filter((m) => !spent.has(m.id));
  const meme = engine.rules.meme_offer === 'weighted' ? weightedMeme(freshMemes, new Set(pools.castIds ?? []), random()) : freshMemes.length ? freshMemes[Math.floor(random() * freshMemes.length)] : undefined;
  if (meme) out.push({ kind: 'meme', id: meme.id, name: meme.name, allusion: meme.allusion, ...(meme.cues ? { cues: meme.cues } : {}) });
  while (out.length < TROPE_OFFER && pool.length) {
    const s = pool.splice(Math.floor(random() * pool.length), 1)[0]!.s;
    out.push({ kind: 'staple', id: s.id, name: s.name, what: s.what, cues: s.cues, jokeHandles: s.jokeHandles });
  }
  return out;
}
