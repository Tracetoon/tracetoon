---
id: retro-rpg
name: Retro video game
# Backlog until the human review votes it ready (docs/genres/backlog.md); used only when pinned.
status: backlog
setting: an 8-bit or 16-bit role-playing game's world: the overworld map, a town with a shop and an inn, a dungeon with a treasure chest, the boss arena, the airship deck, the save point by a campfire, drawn as a pixel-art game comic
audience: a long-time fan of classic console role-playing games
# Casts come from the archetype guide; brainstorming needs scenes this package doesn't ship yet.
brainstorm: off
archetypes:
  - party classes, silent heroes, rivals, shopkeepers, final bosses and slimes from the guide
jokeHooks:
  - grinding XP is rerunning the tests
  - the NPC repeats one line forever
  - the boss has one weak point and it's a config flag
  - the save point is a commit
  - the treasure chest that bites is a test double
  - the continue countdown is a retry
  - the status effect is a flaky test
  - the final boss's second form is the same bug after the fix
props:
  - RPG dialogue box
  - HP bar over a head
  - level-up banner
  - save-point crystal
  - treasure chest
  - battle menu with a cursor
# The lead's era picks one of these (casting.json style_by_era).
styles:
  - retro-eightbit
  - retro-sixteenbit
---
Classic 8-bit and 16-bit console and computer role-playing and adventure games, and modern indies made in their look, excluding Western tabletop fantasy (fantasy-quest) and anime fantasy (anime-fantasy). Everyone is drawn as a game character in the era's pixel look. Every character is a story role plus a visible silhouette plus a capability plus a behavioral contradiction; the joke is the contradiction inside real competence, and the payoff turns on the PR's change. Slimes, riding birds, mimic chests, airships and pocket monsters are cast like characters with their own goals, each a nod to its design family, never one game's exact monster, name or palette. Letter the PR's words in the game's own frames (a dialogue box, an item name, a level-up banner, a battle menu). The comic's twist is the PR's own technical twist made physical in this world (a save point as a commit, a re-roll of the dice as a retry, the mimic as a test double), and the PR's real terms appear on the props and in the lines; show the failure the PR fixes before the payoff, and keep the last line short and lettered large. Battles are turn-based and nobody gets hurt: damage numbers pop up and monsters poof into coins; romance stays off.
