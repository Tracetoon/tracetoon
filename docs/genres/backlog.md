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
| `developer-humor` | full package (119 archetypes, tools cast as coworkers, the business side as the heel) | style mix: `developer-strip`, `dev-office-strip`, `dev-flat-vector`, `dev-stick-figure` |
| `anime-shounen` | full package (B and C-tier cast, no recurring main cast of the top series) | by the lead's era: `shounen-classic`, `shounen-modern` |
| `anime-magical-girls` | full package (mascots and monsters cast like characters) | by the lead's era: `magical-girl-classic`, `magical-girl-modern` |
| `superhero` | full package (B and C-tier heroes, original costumes and insignia) | by the lead's era: `superhero-silver`, `superhero-bronze`, `superhero-modern` |
| `fantasy-quest` | full package (creatures cast like characters, the tabletop session) | by the lead's era: `fantasy-classic`, `fantasy-modern` |
| `cyberpunk` | full package (Western and anime cyberpunk, machines as characters) | by the lead's era: `cyberpunk-retro`, `cyberpunk-anime`, `cyberpunk-modern` |
| `noir-detective` | full package (animal detectives and toons) | by the lead's era: `noir-classic`, `noir-neo` |
| `caper` | full package (spy and heist; gadget cars and henchmen as characters) | by the lead's era: `caper-sixties`, `caper-modern` |
| `retro-rpg` | full package (no series logos, insignia or capture balls) | by the lead's era: `retro-eightbit`, `retro-sixteenbit` |
| `pirates` | lighter package, weight 0.5 | by the lead's era: `pirates-golden`, `pirates-modern` |
| `wild-west` | lighter package, weight 0.5 | by the lead's era: `western-classic`, `western-spaghetti` |
| `post-apocalyptic` | lighter package, weight 0.5 | by the lead's era: `wasteland-eighties`, `wasteland-modern` |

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

The twelve genres converted in December 2026 met 5 and 6 a different way, at the
user's request: candidate pages drawn on real PRs (every era's look shown) went to
a human review page, and each genre was voted ready there, after one rework round
for five of them (no recurring main cast of the top series, no series insignia,
developer humor's four looks). The human vote stood in for the style probe and the
benchmark round; no comicbench score is claimed for them.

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

Empty: every built-in genre is ready. A new genre starts here as a one-file
`genre.md` with `status: backlog` and follows the conversion above. Ids that a
genre absorbed keep working as pins and in comic history through its `replaces`.

**Absorbed by ready genres:** `mecha` and `kaiju` by `anime-scifi`;
`mission-control` by `space-opera`; `everyday` by `developer-humor`; `dungeon-crawl`
by `fantasy-quest`; `heist` and `spy-thriller` by `caper`.

**Dropped:** `time-travel` and `haunted-house` (low value for PR comics). A
repo that pinned one now gets it as a custom genre phrase.

**Weights.** A genre's `weight` (default 1) sets how often it comes round once
it takes turns: the rotation picks the genre that is most overdue, counting
comics since its last use times its weight. With equal weights that is a strict
round-robin; a genre of weight 0.5 waits about twice as long for its turn,
close to half the turns once several genres rotate.
