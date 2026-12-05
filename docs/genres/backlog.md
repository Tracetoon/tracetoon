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

## Backlog, in suggested order

Reorder freely; merges are suggestions to decide when the genre comes up.

| # | Genre | Notes |
| --- | --- | --- |
| — | `mecha` | Absorbed by `anime-scifi` (ready); `replaces: [mecha]` keeps old pins and comics working. |
| 1 | `superhero` | Western capes and teams, golden age to modern; era styles likely (`silver-age`, modern). |
| 2 | `fantasy-quest` | Western sword and sorcery, the counterpart to `anime-fantasy`; could absorb `dungeon-crawl`. |
| 3 | `cyberpunk` | Western and anime cyberpunk together (anime cyberpunk stays out of `anime-scifi`). |
| 4 | `noir-detective` | Hard-boiled and neo-noir. |
| 5 | `spy-thriller` | Could merge with `heist` as one caper genre. |
| 6 | `heist` | See `spy-thriller`. |
| 7 | `retro-rpg` | 8/16-bit game worlds; could take `dungeon-crawl`'s tabletop side. |
| 8 | `dungeon-crawl` | Merge candidate (see `fantasy-quest`, `retro-rpg`). |
| 9 | `kaiju` | Kaiju and tokusatsu. |
| 10 | `pirates` | High-seas adventure. |
| 11 | `wild-west` | Frontier westerns. |
| 12 | `haunted-house` | Haunted-house horror comedy. |
| 13 | `post-apocalyptic` | Wasteland road stories. |
| 14 | `time-travel` | Time machines and paradoxes. |
| 15 | `mission-control` | Real-world spaceflight; space opera covers the fictional side. |
| 16 | `everyday` | Office and home life; may stay a light genre for repos that pin it. |
