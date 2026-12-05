/** Writes the skill's genres.md from src/comic/genres.ts (run: bun scripts/gen-genres.ts). */
import { writeFileSync } from 'node:fs';
import { GENRES, inRotation } from '../src/comic/genres.ts';
import type { Genre } from '../src/comic/genre/types.ts';

const READY = GENRES.filter(inRotation);
const BACKLOG = GENRES.filter((g) => !inRotation(g));

const md = `# Comic genres

The genre comes **first**, before the joke. Genres take turns: \`tracetoon
prepare\` assigns each comic the genre this repo used longest ago (a new
genre goes next), and \`context.comic.genreOptions\` holds it. A refreshed PR
keeps its comic's genre. Map this PR's real moment onto that genre's stakes,
set \`"genre"\` to its id, then find the joke inside that world. \`tracetoon
comic check\` refuses any other genre, unless the user asked for one
(\`"request"\`) or the repo pins one (\`config genre\`). A repo or user can
narrow the turns to some genres with \`config genres\` (comma-separated ids).

Only finished genre packages take turns: the ${READY.length} below. The
${BACKLOG.length} genres listed at the end don't take turns yet (packages still
being benchmarked, and classic one-file genres awaiting conversion); each is
used only when pinned or listed in \`config genres\`.

**Parody the trope, not the property.** Evoke the familiar settings and
character types of a genre's famous works (a cantina of odd aliens, an away
team on a painted planet, a masked dark lord); never name the work or its
characters, and never copy a specific character's design, insignia or ship.

**Your own genres.** Users and repos add genres as genre files, and they
take turns alongside the ones below (\`status: backlog\` keeps one out of the
turns) (an option's \`notes\` is
extra direction from its author). A genre file is Markdown in
\`<config dir>/genres/\` (beside Tracetoon's \`config.json\`) or the repo's
\`.github/tracetoon/genres/\`; a repo genre replaces a user or built-in one with
the same id. \`tracetoon genre list\` shows every genre and where it came from;
\`tracetoon genre check <file-or-folder>\` validates one:

\`\`\`markdown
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
\`\`\`

**A persona roster (optional).** A genre file can add a \`cast:\` list of up to
48 personas, each written \`role: name — details\` with the role one of hero,
mage, warrior, healer, scout, nemesis or side. The author never sees the whole
roster: each comic's \`genreOptions\` entry carries a \`castOffer\` of five,
picked by seed (usually three main-cast roles, a nemesis and a side character;
about one comic in five gets side characters only). Cast from those five and
list their ids in the script's \`personas\`; \`comic check\` rejects any other.

**Genre memes (optional).** A \`memes:\` list of up to 400 famous scenes, lines
and tropes veteran fans know, each \`tier roles: meme — use\` (tier 1 iconic to
3 deep cut; roles comma-separated, or \`any\`). Write each as an allusion,
never naming the work. Each comic's \`genreOptions\` entry carries a
\`memeOffer\` of three, weighted toward the best known, matched to the cast and
never one a recent comic used. Use one when it fits the joke and set the
script's \`meme\` to its id.

**Style mix (optional).** A \`styleMix:\` list of \`style-id weight\` items. The
host then assigns each comic's style (\`assignedStyle\`) from those weights, and
\`comic check\` holds the script to it.

**Genre packages: a generated cast, settings and tropes.** A genre can also be
a folder, \`<id>/genre.md\` (the manifest above) plus JSON data files that the
shared genre engine reads. A package is data only: Markdown and JSON, never
code, so anyone can write and share one safely. \`tracetoon genre check
<folder>\` validates every file against the same rules as the built-in
genres (which live as packages in Tracetoon's \`genres/\` folder):

- \`archetypes.json\`: an archetype guide (archetypes with core, look, engine,
  kit, variants, functions and source anchors; presets with pools and caps).
  Each comic then gets a \`generatedCast\` (a lead, companions and contacts);
  cast from it as the packet says.
- \`casting.json\`: the cast rules (dependencies, caps, editorial notes, preset
  weights, retired archetypes, how many appear on the page, cooldowns), a
  style per era (\`style_by_era\`: the lead's era picks the comic's style) and
  \`match_lead_era\` (cast the companions and contacts from the lead's era, so
  the look fits everyone on the page).
- \`settings.json\`: settings, one assigned per comic (\`assignedSetting\`),
  and \`officeParody\` words the check refuses.
- \`staples.json\` and \`memes.json\`: genre staples and documented fan memes;
  each comic gets a \`tropeOffer\` of three.
- \`presentation.json\`: how non-human archetypes are drawn (base body, traits,
  what the image must not add) and the species words that mislead an image
  model.
- \`scenes.json\` and \`scene-premises.json\`: scenes for the brainstorm
  (\`brainstorm: on\`).

Every rule is data: word lists instead of regular expressions (a \`*\` at a
word's start or end stands for any letters, \`#\` for a number), and ids that
must exist in the package. A manifest with \`extends: <built-in id>\` reuses
that genre's data files with its own manifest and any files it adds.

${READY.map(
  (g: Genre) => `## \`${g.id}\`: ${g.name}

- **Setting:** ${g.setting}
- **Archetypes:** ${g.archetypes.join('; ')}
- **Props that carry the PR's words:** ${g.props.join('; ')}
${g.jokeHooks.length ? `- **Joke hooks:** ${g.jokeHooks.join('; ')}\n` : ''}- **Styles that suit it:** ${g.styles.map((s) => `\`${s}\``).join(', ')}
${g.package?.archetypes ? `- **Cast:** generated from an archetype guide of ${g.package.archetypes.archetypes.length} archetypes in ${Object.keys(g.package.archetypes.presets).length} presets; each comic gets a \`generatedCast\`${g.package.settings ? `, one of ${g.package.settings.settings.length} settings in \`assignedSetting\`` : ''}${g.package.staples || g.package.memes ? ' and a \`tropeOffer\`' : ''}.\n` : ''}${g.cast?.length ? `- **Cast:** a roster of ${g.cast.length} personas; each comic is offered five in \`castOffer\`. Cast from those.\n` : ''}${g.memes?.length ? `- **Memes:** ${g.memes.length} famous scenes and lines; each comic is offered three in \`memeOffer\`.\n` : ''}${g.package?.casting?.style_by_era && !g.styleMix ? `- **Style:** assigned by the lead's era (${Object.entries(g.package.casting.style_by_era).map(([era, st]) => `${era} \`${st}\``).join(', ')}) in \`assignedStyle\`.\n` : ''}${g.styleMix ? `- **Style mix:** ${Object.entries(g.styleMix).map(([k, v]) => `\`${k}\` ${v}`).join(', ')}; each comic's style is assigned in \`assignedStyle\`.\n` : ''}`,
).join('\n')}
## Genres not taking turns yet

Used only when a repo pins one (\`config genre\`) or lists it in \`config
genres\`
([the backlog](https://github.com/Tracetoon/tracetoon/blob/main/docs/genres/backlog.md)).
${BACKLOG.some((g) => g.package?.archetypes) ? `
Packages still being benchmarked:

${BACKLOG.filter((g) => g.package?.archetypes).map((g) => `- \`${g.id}\` (${g.name}): ${g.setting}; a generated cast from ${g.package!.archetypes!.archetypes.length} archetypes; styles ${g.styles.map((s) => `\`${s}\``).join(', ')}.`).join('\n')}
` : ''}
Classic one-file genres awaiting conversion:

${BACKLOG.filter((g) => !g.package?.archetypes).map((g) => `- \`${g.id}\` (${g.name}): ${g.setting}; styles ${g.styles.map((s) => `\`${s}\``).join(', ')}.`).join('\n')}
`;
export const GENRES_MD = md;
if (import.meta.main)
  writeFileSync(
    process.argv[2] ??
      new URL('../plugin/skills/tracetoon/references/genres.md', import.meta.url),
    md,
  );
