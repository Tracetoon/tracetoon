# Genre backlog

Comics take turns through the **ready** genres: full packages that passed the bar
below. The other built-in genres are classic one-file genres (`genres/<id>/genre.md`
only) marked `status: backlog`. They are never assigned by the rotation, but a repo
can still pin one (`tracetoon config set genre pirates`) or list it
(`tracetoon config set genres space-opera,pirates`), and `tracetoon doctor` says so.

This page is the plan for converting them, one at a time.

## Ready genres

| Genre | Package | Style |
| --- | --- | --- |
| `space-opera` | archetypes, casting, presentation, memes, settings, staples | by the lead's era: `space-modern`, `space-classic` |
| `anime-fantasy` | archetypes, casting, presentation, memes, settings, staples, scenes | `anime-fantasy` (style mix) |
| `anime-scifi` | archetypes (100 people, 30 mecha), casting, presentation, memes, settings, staples | by the lead's era: `anime-scifi-retro`, `anime-scifi-nineties`, `anime-scifi-modern` |

## The bar for `status: ready`

`genre check` and the package tests enforce the first two; the rest are the
conversion's own evidence.

1. **A full package**: `archetypes.json` (with presets) and `casting.json`, plus
   `presentation.json`, `memes.json`, `staples.json` and `settings.json`.
2. **An enforced style**: a `styleMix` in `genre.md` or `style_by_era` in
   `casting.json`, so every comic in the genre has the look chosen for it.
3. **Anchored on real works**: every archetype, meme and staple cites real series
   and characters with evidence links, and its page-facing text is a general
   archetype (no names, exact costumes, ships, insignia or scenes).
4. **Tells that read at page size**: every non-human or kitted archetype has a
   presentation entry whose tells read in silhouette (no faint, tiny or
   palm-sized details).
5. **A style probe the user picked from**: the candidate looks drawn on the same
   scripts, hosted side by side, and chosen.
6. **A benchmark round**: a comicbench round where the package beats its
   one-file predecessor (or the current release) overall, without losing on
   about-the-PR.

## How a conversion goes

1. **Research** the genre's works: archetypes (leads, companions, world
   characters) with anchors and evidence, presets, staples, documented fan
   memes and settings. Start from scratch; don't carry over the one-file
   genre's lists.
2. **Build the package** in `genres/<id>/` with `status: backlog`, and run
   `tracetoon genre check genres/<id>`.
3. **Probe the style**: write era or house style candidates in
   `src/comic/styles.ts`, restyle one set of comics in each, and let the user pick.
4. **Run a round** against the one-file genre and the release.
5. **Flip to `status: ready`** with the round's write-up linked from the PR.

The space opera rebuild is the worked example (comicbench write-ups
`docs/rounds/r22-space-opera.md` to `r24-space-opera-v21.md`).

## Backlog

Unranked for now: the order is the user's call. Ids that a genre absorbed keep
working as pins and in comic history through its `replaces`.

| Genre | Notes | Weight |
| --- | --- | --- |
| `developer-humor` | New. Developer humor strips and the jokes developers share, mirroring the audience (as the Tracetoon homepage does); a clean modern look, never stick figures. Absorbs `everyday`. | 1 |
| `anime-shounen` | New. Battle and adventure shounen (pirate crews, ninjas, spirit swordsmen, tournament fighters, hero academies); excludes what the other anime genres cover. | 1 |
| `anime-magical-girls` | New. Magical girl anime and manga; excludes what the other anime genres cover. | 1 |
| `superhero` | Western capes and teams, golden age to modern; era styles likely. | 1 |
| `fantasy-quest` | Western sword and sorcery, the counterpart to `anime-fantasy`. Absorbs `dungeon-crawl`. | 1 |
| `cyberpunk` | Western and anime cyberpunk together (kept out of `anime-scifi`). | 1 |
| `noir-detective` | Hard-boiled and neo-noir. | 1 |
| `caper` | Spy and heist capers. Merges `heist` and `spy-thriller`. | 1 |
| `retro-rpg` | 8/16-bit video game worlds. | 1 |
| `pirates` | High-seas adventure; less source material, so fewer turns. | 0.5 |
| `wild-west` | Frontier westerns; less source material, so fewer turns. | 0.5 |
| `post-apocalyptic` | Wasteland road stories; less source material, so fewer turns. | 0.5 |

**Absorbed by ready genres:** `mecha` and `kaiju` by `anime-scifi`;
`mission-control` by `space-opera`.

**Dropped:** `time-travel` and `haunted-house` (low value for PR comics). A
repo that pinned one now gets it as a custom genre phrase.

**Weights.** A genre's `weight` (default 1) sets how often it comes round once
it takes turns: the rotation picks the genre that is most overdue, counting
comics since its last use times its weight. With equal weights that is a strict
round-robin; a genre of weight 0.5 waits about twice as long for its turn,
close to half the turns once several genres rotate.
