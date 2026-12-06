# Comic styles

Every comic should look like a drawn comic. Set `"style"` to one of these
ids (it expands to a tested prompt) or name a comic tradition in your own
words ("90s alt-weekly strip", "gag manga with screentone"). Pick what suits
this PR's joke; reusing a recent style is fine. If the user asked for a
specific look or characters, use their words in `"request"` and honor them.

These lettering notes suggest a treatment, not a mandatory headline.
`composition.title` decides whether a title is drawn and where it belongs.

| Style | Look | Family | Good for | Palettes |
|---|---|---|---|---|
| `webcomic` | Modern webcomic | webcomic | gag, relatable, everyday, any | full-color |
| `superhero` | American superhero | american | heroic, rescue, big win, showdown, superhero | full-color |
| `silver-age` | Silver Age comic | american | heroic, melodrama, retro, big claim | full-color, limited |
| `alt-comix` | Indie alt-comix | indie | deadpan, awkward, dry humor, existential | limited, bw-accent |
| `shonen-action` | Shonen manga | manga | epic, battle, comeback, speed, rivalry, mecha | bw-accent, full-color |
| `manga-ink` | Seinen manga | manga | tense, mystery, debugging, serious-as-a-joke | bw-accent, limited |
| `shojo` | Shojo manga | manga | dramatic feelings, romance parody, wholesome, devotion | limited, full-color |
| `chibi-anime` | Chibi manga comedy | manga | silly, panic, small fix, cute | full-color, limited |
| `yonkoma` | Yonkoma gag manga | manga | gag, twist, everyday, deadpan | bw-accent, limited |
| `ligne-claire` | Ligne claire | euro | adventure, investigation, clever, travel | full-color |
| `euro-humor` | Franco-Belgian humor | euro | slapstick, chaos, escalation, ensemble | full-color |
| `sunday-strip` | Sunday funnies | newspaper | gag, everyday, relatable, small fix | full-color, limited |
| `editorial-cartoon` | Editorial cartoon | newspaper | commentary, irony, big picture, satire | bw-accent |
| `magazine-cartoon` | Magazine gag cartoon | newspaper | dry wit, understatement, one-liner | bw-accent |
| `webtoon` | Full-color webtoon | webcomic | drama, reaction, slow reveal, vertical | full-color |
| `saturday-cartoon` | 90s Saturday-morning cartoon | american | zany, chaos, slapstick, villain plan | full-color |
| `noir` | Noir graphic novel | american | mystery, debugging, investigation, confession, noir-detective, caper | bw-accent, limited |
| `space-opera` | Space-opera comic | euro | sci-fi, space, epic, space-opera | full-color, limited |
| `space-modern` | Modern space-saga comic | american | sci-fi, space, epic, space-opera | full-color |
| `space-classic` | Classic space-saga comic | american | sci-fi, space, retro, epic, space-opera | full-color |
| `anime-scifi-retro` | Retro anime sci-fi | manga | sci-fi, space, mecha, anime, retro, anime-scifi | full-color |
| `anime-scifi-nineties` | Nineties anime sci-fi | manga | sci-fi, space, mecha, anime, noir, anime-scifi | full-color |
| `anime-scifi-modern` | Modern anime sci-fi | manga | sci-fi, space, mecha, anime, epic, anime-scifi | full-color |
| `cyberpunk-retro` | Retro cyberpunk comic | american | sci-fi, noir, retro, tense, cyberpunk | full-color |
| `cyberpunk-anime` | Anime cyberpunk | manga | sci-fi, anime, noir, tense, cyberpunk | full-color |
| `cyberpunk-modern` | Modern cyberpunk comic | american | sci-fi, noir, tense, epic, cyberpunk | full-color |
| `fantasy-adventure` | Fantasy adventure comic | american | quest, fantasy, dungeon, fantasy-quest | full-color |
| `anime-fantasy` | Fantasy anime | manga | fantasy, isekai, quest, cozy, level up, anime-fantasy | full-color |
| `pixel-16bit` | Pixel comic | webcomic | quest, level up, boss fight, retro, retro-rpg | limited, full-color |

Details (what the image model is asked for):

- **`webcomic`**: modern webcomic, bold clean black ink outlines, bright cel-shaded color, very expressive cartoon faces and big reactions, simple readable backgrounds, crisp panel borders with white gutters. Lettering: bold hand-lettered comic font in white speech balloons, yellow caption boxes, punchy sound effects.
- **`superhero`**: modern American superhero comic book, dynamic foreshortened poses, confident inking with feathered shadows, rich digital coloring, dramatic lighting. Lettering: uppercase comic-book lettering in oval balloons, bold caption boxes, big angular sound effects.
- **`silver-age`**: 1960s American comic book page, Ben-Day halftone dots, bold primary colors, thick inked outlines, melodramatic poses, slightly yellowed newsprint. Lettering: classic uppercase comic lettering in white balloons, exclamation-heavy, narration boxes.
- **`alt-comix`**: indie alternative comic, loose expressive brush ink, slightly wobbly hand-drawn panel borders, flat muted colors, deadpan characters. Lettering: uneven hand-lettered capitals in simple balloons.
- **`shonen-action`**: shonen manga page, energetic black ink, screentone shading, speed lines and impact frames, exaggerated reactions, dynamic camera angles. Lettering: manga balloons with bold lettering, huge hand-drawn sound effects integrated into the art.
- **`manga-ink`**: seinen manga page, detailed black ink linework, crosshatching and screentone, cinematic paneling, restrained, tense expressions. Lettering: clean manga lettering in balloons, sparse narration boxes.
- **`shojo`**: shojo manga page, delicate fine linework, sparkle and flower screentones, big emotive eyes, soft pastel tones, panels that break their borders for emotional beats. Lettering: elegant manga lettering, floating inner-monologue text, sparkly emphasis.
- **`chibi-anime`**: comedic chibi manga, super-deformed characters with big heads, sweat drops, anger marks and comic tears, simple screentone backgrounds, bold ink outlines. Lettering: rounded bubbly balloons, wobbly panic lettering.
- **`yonkoma`**: yonkoma gag manga, clean simple ink linework, cute deformed characters, flat light tones, tidy rectangular panels. Lettering: small neat balloons, a quiet beat before the last-panel punchline.
- **`ligne-claire`**: ligne claire European comic, clean uniform ink outlines, flat bright colors, detailed tidy backgrounds, no hatching. Lettering: neat hand lettering in clean rounded balloons.
- **`euro-humor`**: Franco-Belgian humor comic, round bouncy cartoon characters with big noses, lively brush ink, bright flat colors, busy funny background details. Lettering: lively hand lettering in rounded balloons, onomatopoeia drawn into the scene.
- **`sunday-strip`**: classic Sunday newspaper comic strip, simple expressive cartoon characters, warm flat colors, confident brush outlines, slight newsprint texture. Lettering: friendly hand-lettered balloons.
- **`editorial-cartoon`**: newspaper editorial cartoon, scratchy pen-and-ink crosshatching, exaggerated original figures, words written on the objects that matter, single gray wash. Lettering: hand-lettered words on objects in the scene, a short caption under the drawing.
- **`magazine-cartoon`**: sophisticated magazine gag cartoon, loose confident pen line, light gray wash, understated deadpan characters. Lettering: a single typeset caption beneath the drawing, set in quotes when someone speaks.
- **`webtoon`**: full-color webtoon, clean digital lineart, soft gradient cel shading, glossy modern characters, big reaction close-ups, generous space between panels. Lettering: clean digital balloons, oversized reaction text.
- **`saturday-cartoon`**: 1990s Saturday-morning TV cartoon look drawn as a comic, thick outlines, angular stylized characters, saturated flat colors, squash-and-stretch expressions. Lettering: chunky cartoon lettering in bold balloons, loud sound effects.
- **`noir`**: noir graphic novel, heavy black ink shadows, venetian-blind light, rain, chiaroscuro, trench coats. Lettering: typewriter caption boxes with hard-boiled narration, tight balloons.
- **`space-opera`**: inked European science-fiction comic, clean confident line, bold flat colors, sweeping starships and alien vistas, grounded proportions, cinematic wide shots, quiet backgrounds behind dialogue. Lettering: clean uppercase comic lettering in white balloons, words in the scene lettered large on hull markings, crates and door signs, bold sound effects.
- **`space-modern`**: modern space-saga comic book art, confident clean black ink outlines with heavier outer contours and fine interior lines, realistic anatomy and carefully drawn faces with clear natural expressions, no caricature, bold spotted blacks and clean silhouettes, digital comic coloring in flat base colors with hard-edged cel shadows on figures, soft gradients only in skies, haze and glows, glowing colored linework on energy beams, engines and screens, machinery and architecture in precise thinner, slightly desaturated linework behind the characters, rim light separating each figure from the background, one dominant mood color per scene, deep shadows and darker sets with figures and faces lit brighter so they read at a glance, action beats inked with the same energy as the line work: bold ruled speed lines, impact bursts with flying debris and figures leaning hard into the motion. Lettering: all-caps comic lettering in white oval balloons with thin black borders, jagged burst balloons for shouts, rectangular caption boxes, words in the scene lettered large on hull stencils, crates and door signs, huge outlined sound effects bursting over the art.
- **`space-classic`**: 1970s newsstand comic book page printed on yellowed newsprint, loose energetic brush-and-pen inks with heavy feathering, scratchy crosshatched shadows and big spotted blacks, theatrical action poses and emotive drawn faces with realistic anatomy, no caricature, flat four-color process coloring in muted teal, violet, mustard, rust and pink, slightly off-register, flat color fields behind the figures, visible halftone dots in light tints, no gradients, starships in bold inked line. Lettering: hand-lettered all-caps comic lettering with bold italic emphasis words, cream balloons with black borders, yellow-orange narration captions, words in the scene stenciled large on hulls, crates and blast doors, huge outlined multicolor sound effects bursting over the art.
- **`anime-scifi-retro`**: late 1970s and 1980s television anime science fiction drawn as a comic page, thick even black outlines, hand-inked cel shading in two flat tones, saturated primary colors on uniforms and machines, airbrushed gradients only in starfields, engine glows and explosions, angular faces with large glossy eyes and sharp highlights, chunky hard-edged mechanical design with visible panel lines and rivets, hand-drawn speed lines and impact flashes, figures clear against simple backgrounds. Lettering: clean anime-style balloons with thin borders, bold block captions, words in the scene stenciled large on hulls, hangar walls and launch decks, huge hand-drawn sound effects bursting over the art.
- **`anime-scifi-nineties`**: 1990s cel anime science fiction drawn as a comic page, crisp fine black ink lines, flat cel colors with one hard shadow tone and a small highlight, muted palettes of teal, amber and dusty red, lanky realistic proportions and expressive faces with smaller eyes, lived-in ships, grimy machinery and cluttered hangars in thinner line behind the characters, strong silhouettes, deadpan acting in close-ups and loose energetic action poses. Lettering: clean anime-style balloons, small caption boxes, words in the scene lettered large on hull markings, bounty posters and warning signs, bold hand-drawn sound effects in the art.
- **`anime-scifi-modern`**: modern digital anime science fiction drawn as a comic page, clean thin uniform line art, two-tone cel shading with crisp rim highlights, bright clean colors, glowing light on thrusters, beam weapons and screens, sleek machines with sharp panel lines and glowing joints, large expressive eyes and clear acting, dynamic foreshortened action poses, figures standing out sharply from detailed but quieter sets. Lettering: clean anime-style balloons with thin borders, sleek caption boxes, words in the scene lettered large on hull plating, hangar banners and launch gantries, huge outlined sound effects bursting over the art.
- **`cyberpunk-retro`**: 1980s and early 1990s cyberpunk comic book page, gritty brush-and-pen inks with heavy blacks and crosshatched shadows, hard-edged realistic figures with no caricature, flat process coloring in hot magenta, electric cyan and sodium orange over deep blue-black, neon light drawn as flat bright halos, rain in ruled ink lines, towering cluttered cityscapes with huge signs and hanging cables behind the figures, chrome drawn with bold white highlights. Lettering: hand-lettered all-caps comic lettering in white balloons, boxy green-on-black caption boxes, words in the scene lettered large on neon signs, shop shutters and corporate towers, huge outlined sound effects.
- **`cyberpunk-anime`**: 1990s cel anime cyberpunk drawn as a comic page, crisp fine black lines, flat cel colors with one hard shadow tone and sharp highlights, moody palettes of teal, violet and amber with neon pink accents, realistic proportions and serious faces with smaller eyes, dense city towers, cables and machinery in thinner line behind the characters, glowing screens and signs, motorcycle light trails streaking across the panel. Lettering: clean anime-style balloons with thin borders, small caption boxes, words in the scene lettered large on neon signs, warning stencils and building screens, bold hand-drawn sound effects in the art.
- **`cyberpunk-modern`**: modern cyberpunk comic book art, confident clean black ink outlines with heavier outer contours, realistic anatomy and expressive faces, no caricature, digital coloring with hard-edged cel shadows and glowing neon rim light in magenta, cyan and yellow, chrome implants with sharp bright highlights, rain-slick streets reflecting signs, dense city sets in thinner desaturated line behind the figures, dynamic action poses with bold ruled speed lines and impact bursts. Lettering: all-caps comic lettering in white balloons with thin black borders, glitchy digital caption boxes, words in the scene lettered large on neon signs, holo billboards and shop shutters, huge outlined sound effects bursting over the art.
- **`fantasy-adventure`**: inked fantasy adventure comic book, heroic poses, castles, dungeons and enchanted forests, rich flat coloring with dramatic torchlight. Lettering: classic comic lettering in balloons, parchment caption boxes, carved-rune signs in the scene.
- **`anime-fantasy`**: full-color fantasy anime, clean cel shading, cinematic composition, expressive anime faces and comic reactions, restrained glow that never competes with the lettering. Lettering: clean anime-style balloons, glowing fantasy status windows as captions, hand-drawn sound effects in the art.
- **`pixel-16bit`**: pixel-art comic, crisp 16-bit pixels, clear panel borders, chunky expressive sprites, video-game UI framing. Lettering: pixel-font RPG dialogue boxes.

Palettes: `full-color`; `bw-accent` (black and white with one accent color,
set `"accent"`, e.g. "red"); `duotone` (two inks); `limited` (3 to 4 colors).
