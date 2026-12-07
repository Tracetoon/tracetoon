# Comic genres

The genre comes **first**, before the joke. Genres take turns: `tracetoon
prepare` assigns each comic the genre this repo used longest ago (a new
genre goes next), and `context.comic.genreOptions` holds it. A refreshed PR
keeps its comic's genre. Map this PR's real moment onto that genre's stakes,
set `"genre"` to its id, then find the joke inside that world. `tracetoon
comic check` refuses any other genre, unless the user asked for one
(`"request"`) or the repo pins one (`config genre`). A repo or user can
narrow the turns to some genres with `config genres` (comma-separated ids).

Only finished genre packages take turns: the 15 below. The
0 genres listed at the end don't take turns yet (packages still
being benchmarked, and classic one-file genres awaiting conversion); each is
used only when pinned or listed in `config genres`.

**Parody the trope, not the property.** Evoke the familiar settings and
character types of a genre's famous works (a cantina of odd aliens, an away
team on a painted planet, a masked dark lord); never name the work or its
characters, and never copy a specific character's design, insignia or ship.

**Your own genres.** Users and repos add genres as genre files, and they
take turns alongside the ones below (`status: backlog` keeps one out of the
turns) (an option's `notes` is
extra direction from its author). A genre file is Markdown in
`<config dir>/genres/` (beside Tracetoon's `config.json`) or the repo's
`.github/tracetoon/genres/`; a repo genre replaces a user or built-in one with
the same id. `tracetoon genre list` shows every genre and where it came from;
`tracetoon genre check <file-or-folder>` validates one:

```markdown
---
id: build-pirates
name: Build pirates
setting: a leaky galleon in a storm of failing builds
archetypes:
  - one-eyed captain
  - parrot that repeats log lines
props:
  - treasure map
  - flag on the mast
jokeHooks:
  - the treasure is a green check
styles:
  - webcomic
---
Optional notes for the comic author.
```

**A persona roster (optional).** A genre file can add a `cast:` list of up to
48 personas, each written `role: name — details` with the role one of hero,
mage, warrior, healer, scout, nemesis or side. The author never sees the whole
roster: each comic's `genreOptions` entry carries a `castOffer` of five,
picked by seed (usually three main-cast roles, a nemesis and a side character;
about one comic in five gets side characters only). Cast from those five and
list their ids in the script's `personas`; `comic check` rejects any other.

**Genre memes (optional).** A `memes:` list of up to 400 famous scenes, lines
and tropes veteran fans know, each `tier roles: meme — use` (tier 1 iconic to
3 deep cut; roles comma-separated, or `any`). Write each as an allusion,
never naming the work. Each comic's `genreOptions` entry carries a
`memeOffer` of three, weighted toward the best known, matched to the cast and
never one a recent comic used. Use one when it fits the joke and set the
script's `meme` to its id.

**Style mix (optional).** A `styleMix:` list of `style-id weight` items. The
host then assigns each comic's style (`assignedStyle`) from those weights, and
`comic check` holds the script to it.

**Genre packages: a generated cast, settings and tropes.** A genre can also be
a folder, `<id>/genre.md` (the manifest above) plus JSON data files that the
shared genre engine reads. A package is data only: Markdown and JSON, never
code, so anyone can write and share one safely. `tracetoon genre check
<folder>` validates every file against the same rules as the built-in
genres (which live as packages in Tracetoon's `genres/` folder):

- `archetypes.json`: an archetype guide (archetypes with core, look, engine,
  kit, variants, functions and source anchors; presets with pools and caps).
  Each comic then gets a `generatedCast` (a lead, companions and contacts);
  cast from it as the packet says.
- `casting.json`: the cast rules (dependencies, caps, editorial notes, preset
  weights, retired archetypes, how many appear on the page, cooldowns), a
  style per era (`style_by_era`: the lead's era picks the comic's style) and
  `match_lead_era` (cast the companions and contacts from the lead's era, so
  the look fits everyone on the page).
- `settings.json`: settings, one assigned per comic (`assignedSetting`),
  and `officeParody` words the check refuses.
- `staples.json` and `memes.json`: genre staples and documented fan memes;
  each comic gets a `tropeOffer` of three.
- `presentation.json`: how non-human archetypes are drawn (base body, traits,
  what the image must not add) and the species words that mislead an image
  model.
- `scenes.json` and `scene-premises.json`: scenes for the brainstorm
  (`brainstorm: on`).

Every rule is data: word lists instead of regular expressions (a `*` at a
word's start or end stands for any letters, `#` for a number), and ids that
must exist in the package. A manifest with `extends: <built-in id>` reuses
that genre's data files with its own manifest and any files it adds.

## `anime-fantasy`: Anime fantasy

- **Setting:** an original sword-and-sorcery other world, drawn as fantasy and isekai anime
- **Archetypes:** isekai protagonists, companions and world characters from the archetype guide
- **Props that carry the PR's words:** floating status window; guild quest board; adventurer rank card; spell circle; tavern menu board
- **Styles that suit it:** `anime-fantasy`
- **Cast:** generated from an archetype guide of 106 archetypes in 12 presets; each comic gets a `generatedCast`, one of 12 settings in `assignedSetting` and a `tropeOffer`.
- **Style mix:** `anime-fantasy` 1; each comic's style is assigned in `assignedStyle`.

## `anime-magical-girls`: Magical girl anime

- **Setting:** magical girl worlds: a school rooftop, a transformation in ribbons and light, a city at night under a monster attack, a witch's shop, the mascot's secret hideout, an idol stage, drawn as magical girl anime
- **Archetypes:** magical girls, mascots, mentors, rivals and monsters from the archetype guide
- **Props that carry the PR's words:** transformation brooch held up big; wand taller than its owner; team pose banner; school locker; the mascot's contract scroll; sparkle burst
- **Joke hooks:** the transformation sequence takes longer than the fix; the mascot's contract hides one clause; the team pose before the deploy; the monster of the week is a flaky test; the purification beam is a rollback; the disguise nobody sees through is a renamed variable; the card captured is the missing config; the friendship power merges the branches
- **Styles that suit it:** `magical-girl-classic`, `magical-girl-modern`
- **Cast:** generated from an archetype guide of 100 archetypes in 10 presets; each comic gets a `generatedCast`, one of 12 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (classic `magical-girl-classic`, modern `magical-girl-modern`) in `assignedStyle`.

## `anime-scifi`: Anime sci-fi

- **Setting:** anime science fiction's worlds: space battleship bridges, mech hangars and cockpits, colony cylinders, bounty-hunter boats, pilot academies and city battlefields, drawn as anime
- **Archetypes:** anime sci-fi pilots, crews, captains, mechanics, rivals and contacts from the archetype guide
- **Props that carry the PR's words:** giant hangar banner; huge stenciled hull lettering; launch deck warning sign; big bridge main screen; mech maintenance board; bounty poster pasted on a wall
- **Joke hooks:** the ultimate attack needs one config flag; the mech won't launch until the checks pass; the combining sequence stalls on one missing part; the test pilot has been flying the simulator all along; the sortie fails until the chief mechanic tightens one bolt; the main screen shows the one red line holding the launch; the ace's legendary custom tuning is one changed setting; the superweapon charges for a whole episode and fizzles on a typo
- **Styles that suit it:** `anime-scifi-retro`, `anime-scifi-nineties`, `anime-scifi-modern`
- **Cast:** generated from an archetype guide of 130 archetypes in 12 presets; each comic gets a `generatedCast`, one of 12 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (retro `anime-scifi-retro`, nineties `anime-scifi-nineties`, modern `anime-scifi-modern`) in `assignedStyle`.

## `anime-shounen`: Shounen anime

- **Setting:** battle and adventure shounen's worlds: a training ground, a tournament arena, a pirate crew's ship, a ninja village gate, a spirit swordsmen's battlefield, a hero academy yard, a sports court, drawn as shounen anime
- **Archetypes:** shounen heroes, rivals, mentors, crews and spirits from the archetype guide
- **Props that carry the PR's words:** giant training scroll; tournament bracket board; wanted poster pasted on a wall; attack-name banner across the panel; ramen stand sign; dojo signboard
- **Joke hooks:** a whole training arc to fix one test; the power reading goes off the scale on a one-line diff; shouting the attack name before the deploy; the rival turns out to be the linter; the friendship speech that turns the fight is a code review; a flashback in the middle of the fight explains the bug; the tournament bracket is the test matrix; the sealed beast is a config flag
- **Styles that suit it:** `shounen-classic`, `shounen-modern`
- **Cast:** generated from an archetype guide of 102 archetypes in 10 presets; each comic gets a `generatedCast`, one of 12 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (classic `shounen-classic`, modern `shounen-modern`) in `assignedStyle`.

## `caper`: Spy and heist caper

- **Setting:** spy-fi and heist capers' worlds: a crew hideout with the blueprint board, a bank vault, a casino floor, a museum gala, a villain's volcano lair, a gadget lab, a getaway chase, drawn as a caper comic
- **Archetypes:** masterminds, safecrackers, agents, quartermasters, villains and getaway cars from the guide
- **Props that carry the PR's words:** vault blueprint on a big board; laser-grid panel; safe dial drawn huge; dossier stamped TOP SECRET; gadget tag on a briefcase; self-destruct countdown
- **Joke hooks:** the elaborate plan versus the door that was unlocked; the briefing on the big board is the diff; the gadget does exactly one thing and it's the right one; the laser grid is a test matrix; the villain explains the whole diff before the trap; the decoy briefcase is a test double; the disarm switch is a feature flag; the getaway is a rollback
- **Styles that suit it:** `caper-sixties`, `caper-modern`
- **Cast:** generated from an archetype guide of 104 archetypes in 10 presets; each comic gets a `generatedCast`, one of 12 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (sixties `caper-sixties`, modern `caper-modern`) in `assignedStyle`.

## `cyberpunk`: Cyberpunk

- **Setting:** cyberpunk's neon cities: rain-slick streets under giant signs, a netrunner's den full of cables, a fixer's bar, a corporate tower penthouse, a server vault, a night market, a rooftop with flying cars, drawn as a cyberpunk comic
- **Archetypes:** netrunners, street samurai, fixers, androids, rogue AIs and drones from the archetype guide
- **Props that carry the PR's words:** giant neon shop sign; jacked-in deck with cables; holo billboard; ICE wall drawn as a glowing grid; fixer's job board; corporate tower logo shape
- **Joke hooks:** the firewall is one sleepy guard; the heroic hack is a typo fix; the implant needs a reboot; the ICE wall is a rate limit; the memory implant serves yesterday's cache; the decoy android is a test double; the trace countdown is a CI timeout; the rogue AI only wanted its tests to pass
- **Styles that suit it:** `cyberpunk-retro`, `cyberpunk-anime`, `cyberpunk-modern`
- **Cast:** generated from an archetype guide of 101 archetypes in 10 presets; each comic gets a `generatedCast`, one of 12 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (retro `cyberpunk-retro`, anime `cyberpunk-anime`, modern `cyberpunk-modern`) in `assignedStyle`.

## `developer-humor`: Developer humor

- **Setting:** a developer's working life: a standup, a code review, an on-call night, a deploy gone sideways, a pairing session, a hackathon
- **Archetypes:** developers, reviewers, product people and personified tools from the archetype guide
- **Props that carry the PR's words:** giant sticky note; standup board; big glowing monitor; the launch-day slide deck; pull request page on a wall screen; on-call pager held up; the big deploy button
- **Joke hooks:** it works on my machine; it was the cache all along; sure, let's deploy on Friday; the sales VP already sold the feature that does not exist; the flaky test passes only when someone watches; the build server has moods; the code review nitpicks a comment and approves the bug; the AI assistant agrees with every correction
- **Styles that suit it:** `developer-strip`, `dev-office-strip`, `dev-flat-vector`, `dev-stick-figure`
- **Cast:** generated from an archetype guide of 119 archetypes in 12 presets; each comic gets a `generatedCast`, one of 12 settings in `assignedSetting` and a `tropeOffer`.
- **Style mix:** `developer-strip` 3, `dev-office-strip` 3, `dev-flat-vector` 2, `dev-stick-figure` 2; each comic's style is assigned in `assignedStyle`.

## `fantasy-quest`: Fantasy quest

- **Setting:** Western fantasy adventure's worlds: a tavern where the party meets, a torchlit dungeon, a dragon's lair on its hoard, a wizard's tower, a road and a campfire, a castle court, the tabletop where it's all imagined, drawn as a fantasy comic
- **Archetypes:** wizards, knights, rogues, bards, dungeon masters, dragons and mimics from the archetype guide
- **Props that carry the PR's words:** quest scroll; spellbook page held open; carved gate runes drawn big; tavern notice board; map with an X; a huge twenty-sided die
- **Joke hooks:** the prophecy was a config flag; the spell works only when spelled exactly; the dragon hoards cache entries; the mimic chest is a test double; the natural 1 on the deploy roll; the loot split argument is a merge conflict; the side quest eats the main quest; the dungeon master's twist is the one changed line
- **Styles that suit it:** `fantasy-classic`, `fantasy-modern`
- **Cast:** generated from an archetype guide of 102 archetypes in 10 presets; each comic gets a `generatedCast`, one of 12 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (classic `fantasy-classic`, modern `fantasy-modern`) in `assignedStyle`.

## `noir-detective`: Noir detective

- **Setting:** hard-boiled noir's city at night: the private eye's office behind a frosted-glass door, a rain-soaked street under a streetlamp, a blue-lit jazz club, an interrogation room, the waterfront, a mansion drawing room, drawn as a noir comic
- **Archetypes:** private eyes, fatales, informants, cops, crime bosses and animal detectives from the guide
- **Props that carry the PR's words:** evidence board with red string; case file stamped big; frosted office door lettering; newspaper headline held up; chalk outline of the stolen object; the streetlamp's hard light
- **Joke hooks:** the culprit was the cache all along; the clue is one character; the witness only speaks in logs; the alibi is a test that never ran; the red herring is a misleading log line; the evidence board's red string is the call graph; the narration explains the whole diff; the case was about something else all along
- **Styles that suit it:** `noir-classic`, `noir-neo`
- **Cast:** generated from an archetype guide of 102 archetypes in 11 presets; each comic gets a `generatedCast`, one of 12 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (classic `noir-classic`, neo `noir-neo`) in `assignedStyle`.

## `pirates`: High-seas pirates

- **Setting:** the high seas' worlds: a pirate ship's deck in a storm, the captain's cabin, the crow's nest, a treasure island beach, a port tavern, a navy fort, a ghost ship in fog, drawn as a pirate adventure comic
- **Archetypes:** captains, crews, navy officers, parrots and legendary ships from the archetype guide
- **Props that carry the PR's words:** treasure map with an X; wanted poster; ship's log held open; message in a bottle; treasure chest; the black flag
- **Joke hooks:** the treasure is a merged PR; the map leads to the wrong branch; mutiny over a renamed file; the pirate code is more guidelines than a lint rule; the parrot repeats the secret in the logs; the black spot is a failing check; the ghost ship is a zombie process; walking the plank is a rollback
- **Styles that suit it:** `pirates-golden`, `pirates-modern`
- **Cast:** generated from an archetype guide of 60 archetypes in 8 presets; each comic gets a `generatedCast`, one of 10 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (golden `pirates-golden`, modern `pirates-modern`) in `assignedStyle`.

## `post-apocalyptic`: Wasteland

- **Setting:** the wasteland after the fall, played as adventure comedy: a convoy on a broken highway, a scrap fort, a vault door opening, a trading post, a ruined mall, an oasis, drawn as a wasteland comic
- **Archetypes:** road warriors, scrap tinkerers, traders, vault dwellers, war rigs and robots from the guide
- **Props that carry the PR's words:** spray-painted road sign; barter board; salvage crate stencil; radio scanner; vault door number drawn big; steering wheel on a pole
- **Joke hooks:** the last working build is guarded like water; a relic from the old world is a README; trading for one passing test; the legacy system still running after centuries; the war rig runs on duct tape and one patch; the vault door opens on the wrong branch; the radio signal is a webhook from far away; the old-world vending machine still works if you kick it right
- **Styles that suit it:** `wasteland-eighties`, `wasteland-modern`
- **Cast:** generated from an archetype guide of 61 archetypes in 8 presets; each comic gets a `generatedCast`, one of 10 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (eighties `wasteland-eighties`, modern `wasteland-modern`) in `assignedStyle`.

## `retro-rpg`: Retro video game

- **Setting:** an 8-bit or 16-bit role-playing game's world: the overworld map, a town with a shop and an inn, a dungeon with a treasure chest, the boss arena, the airship deck, the save point by a campfire, drawn as a pixel-art game comic
- **Archetypes:** party classes, silent heroes, rivals, shopkeepers, final bosses and slimes from the guide
- **Props that carry the PR's words:** RPG dialogue box; HP bar over a head; level-up banner; save-point crystal; treasure chest; battle menu with a cursor
- **Joke hooks:** grinding XP is rerunning the tests; the NPC repeats one line forever; the boss has one weak point and it's a config flag; the save point is a commit; the treasure chest that bites is a test double; the continue countdown is a retry; the status effect is a flaky test; the final boss's second form is the same bug after the fix
- **Styles that suit it:** `retro-eightbit`, `retro-sixteenbit`
- **Cast:** generated from an archetype guide of 100 archetypes in 10 presets; each comic gets a `generatedCast`, one of 12 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (eightbit `retro-eightbit`, sixteenbit `retro-sixteenbit`) in `assignedStyle`.

## `space-opera`: Space opera

- **Setting:** a space saga's galaxy: starship bridges, docking bays, cantinas, alien markets, volcanic worlds, cloud cities and open space, drawn as a space-saga comic book
- **Archetypes:** space-opera captains, crews, rivals and contacts from the archetype guide
- **Props that carry the PR's words:** giant main viewscreen; huge stenciled hull lettering; big stenciled cargo crate label; airlock door warning sign; bounty poster pasted on a wall; giant hanging banner
- **Styles that suit it:** `space-modern`, `space-classic`
- **Cast:** generated from an archetype guide of 130 archetypes in 10 presets; each comic gets a `generatedCast`, one of 14 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (modern `space-modern`, classic `space-classic`) in `assignedStyle`.

## `superhero`: Superhero

- **Setting:** superhero comics' worlds: city rooftops at night, a team headquarters, a cave base, a villain's lair with a deathtrap, a newsstand street, a cosmic void, a school for gifted kids, drawn as a superhero comic
- **Archetypes:** heroes, sidekicks, villains, civilians and hero machines from the archetype guide
- **Props that carry the PR's words:** hero signal in the sky; newspaper front page held up; villain blueprint on a big board; deathtrap control lever; team headquarters big screen; giant prop in the trophy room
- **Joke hooks:** the superpower is reading the error message; the villain explains the whole diff before the trap; the deathtrap has a test that never runs; the quick change happens in a server closet; the hero signal in the sky is a failing build badge; the team-up starts with a fight over a misunderstanding of the API; the evil twin is a forked config; the secret identity is a renamed variable
- **Styles that suit it:** `superhero-silver`, `superhero-bronze`, `superhero-modern`
- **Cast:** generated from an archetype guide of 100 archetypes in 10 presets; each comic gets a `generatedCast`, one of 12 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (silver `superhero-silver`, bronze `superhero-bronze`, modern `superhero-modern`) in `assignedStyle`.

## `wild-west`: Wild West

- **Setting:** the frontier's worlds: a dusty main street at high noon, the saloon, the sheriff's jail, a train roof, a stagecoach on a canyon road, a cattle drive campfire, a gold mine, drawn as a western comic
- **Archetypes:** sheriffs, outlaws, gamblers, prospectors, telegraph operators and horses from the guide
- **Props that carry the PR's words:** wanted poster; saloon sign; telegraph message; sheriff's star drawn big; swinging saloon doors; a lasso coil
- **Joke hooks:** a showdown with a flaky test at high noon; this town is not big enough for two configs; the outlaw is a hidden dependency; the telegraph message is a webhook; the wanted poster is the bug report; the new sheriff in town is the linter; the quick-draw contest is a race condition; riding into the sunset is the merge
- **Styles that suit it:** `western-classic`, `western-spaghetti`
- **Cast:** generated from an archetype guide of 60 archetypes in 8 presets; each comic gets a `generatedCast`, one of 10 settings in `assignedSetting` and a `tropeOffer`.
- **Style:** assigned by the lead's era (classic `western-classic`, spaghetti `western-spaghetti`) in `assignedStyle`.

## Genres not taking turns yet

Used only when a repo pins one (`config genre`) or lists it in `config
genres`
([the backlog](https://github.com/Tracetoon/tracetoon/blob/main/docs/genres/backlog.md)).

Classic one-file genres awaiting conversion:


