/**
 * Comic art styles. Every preset is a comic tradition (inks, color, lettering,
 * balloons, panels), because a PR comic should look like a comic, not an
 * illustration. A comic can also use the agent's own words, and an explicit
 * user request always wins. Reusing a style is fine when it suits the joke.
 */
import type { Palette, PanelBackground, StyleFamily } from './types.ts';

export interface Style {
  id: string;
  name: string;
  /** The comic tradition, for the page summary. */
  family: StyleFamily;
  /** The style block for image prompts. */
  prompt: string;
  /** Palettes that suit it; the first is the default. */
  palettes: Palette[];
  /** Moods it is good at, to help pick. */
  moods: string[];
  /** Lettering direction for the image model. */
  lettering: string;
  /**
   * How this style draws a panel background the author asked for, when the
   * shared wording doesn't suit it (a modern comic simplifies the set behind a
   * close-up instead of blurring it like a camera).
   */
  backgrounds?: Partial<Record<PanelBackground, string>>;
}

export const STYLES: Style[] = [
  {
    id: 'webcomic',
    name: 'Modern webcomic',
    family: 'webcomic',
    prompt:
      'modern webcomic, bold clean black ink outlines, bright cel-shaded color, very expressive cartoon faces and big reactions, simple readable backgrounds, crisp panel borders with white gutters',
    palettes: ['full-color'],
    moods: ['gag', 'relatable', 'everyday', 'any'],
    lettering:
      'bold hand-lettered comic font in white speech balloons, yellow caption boxes, punchy sound effects',
  },
  {
    id: 'superhero',
    name: 'American superhero',
    family: 'american',
    prompt:
      'modern American superhero comic book, dynamic foreshortened poses, confident inking with feathered shadows, rich digital coloring, dramatic lighting',
    palettes: ['full-color'],
    moods: ['heroic', 'rescue', 'big win', 'showdown', 'superhero'],
    lettering:
      'uppercase comic-book lettering in oval balloons, bold caption boxes, big angular sound effects',
  },
  {
    id: 'silver-age',
    name: 'Silver Age comic',
    family: 'american',
    prompt:
      '1960s American comic book page, Ben-Day halftone dots, bold primary colors, thick inked outlines, melodramatic poses, slightly yellowed newsprint',
    palettes: ['full-color', 'limited'],
    moods: ['heroic', 'melodrama', 'retro', 'big claim'],
    lettering:
      'classic uppercase comic lettering in white balloons, exclamation-heavy, narration boxes',
  },
  // Superhero's era styles (genre casting.json `style_by_era` assigns one by the lead's era):
  // drawn comics in the look of each era's newsstand superhero books.
  {
    id: 'superhero-silver',
    name: 'Silver Age superhero comic',
    family: 'american',
    prompt:
      '1960s American superhero comic book page printed on newsprint, bold even black ink outlines, clean heroic anatomy and square confident faces, no caricature, flat four-color process coloring in bright primaries, visible Ben-Day halftone dots in tints and skies, big theatrical poses with arms flung wide, flat color backgrounds behind the figures, starburst impacts and bold action lines, gadgets and machines drawn big and boxy',
    palettes: ['full-color'],
    moods: ['heroic', 'melodrama', 'retro', 'showdown', 'superhero'],
    lettering:
      'hand-lettered all-caps comic lettering in white balloons with bold italic emphasis words, yellow narration boxes, exclamation-heavy dialogue, huge outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simple background behind the characters: one flat printed color field with halftone dots, kept sharp',
      detailed: 'Detailed city background in bold ink and flat printed color',
    },
  },
  {
    id: 'superhero-bronze',
    name: 'Bronze Age superhero comic',
    family: 'american',
    prompt:
      '1970s and early 1980s American superhero comic book page, dynamic muscular anatomy and emotive drawn faces with realistic proportions, no caricature, heavier brush inks with feathered shadows and big spotted blacks, moody four-color process coloring in deep blues, purples, reds and greens, visible halftone dots in light tints, rain-slick city streets, rooftops and water towers at night, dramatic diagonal compositions and figures leaping out of the panel',
    palettes: ['full-color'],
    moods: ['heroic', 'showdown', 'retro', 'drama', 'superhero'],
    lettering:
      'hand-lettered all-caps comic lettering in white balloons, thought balloons with bubble tails, yellow narration captions, words in the scene lettered large on signs and billboards, huge outlined multicolor sound effects',
    backgrounds: {
      soft: 'Simple background behind the characters: one flat printed color field with a few inked lines',
      detailed: 'Detailed city background in loose brush ink and flat printed color',
    },
  },
  {
    id: 'superhero-modern',
    name: 'Modern superhero comic',
    family: 'american',
    prompt:
      'modern American superhero comic book art, confident clean black ink outlines with heavier outer contours and fine interior lines, realistic anatomy and carefully drawn faces with clear natural expressions, no caricature, bold spotted blacks and clean silhouettes, digital coloring in flat base colors with hard-edged cel shadows, glowing colored energy effects on powers and gadgets, rim light separating each figure from the background, dynamic foreshortened action poses with bold ruled speed lines and impact bursts with flying debris, detailed but quieter city sets behind the characters',
    palettes: ['full-color'],
    moods: ['heroic', 'rescue', 'big win', 'showdown', 'superhero'],
    lettering:
      'all-caps comic lettering in white oval balloons with thin black borders, jagged burst balloons for shouts, rectangular caption boxes, words in the scene lettered large on signs and screens, huge outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the set in fewer, thinner lines and flat muted color, kept sharp, no blur',
      detailed: 'Detailed background in precise thin linework that stays quieter than the characters',
      'speed-lines': 'Speed lines behind the characters, ruled straight and clean in the scene\'s mood color, the figures kept sharp',
    },
  },
  {
    id: 'alt-comix',
    name: 'Indie alt-comix',
    family: 'indie',
    prompt:
      'indie alternative comic, loose expressive brush ink, slightly wobbly hand-drawn panel borders, flat muted colors, deadpan characters',
    palettes: ['limited', 'bw-accent'],
    moods: ['deadpan', 'awkward', 'dry humor', 'existential'],
    lettering: 'uneven hand-lettered capitals in simple balloons',
  },
  {
    id: 'shonen-action',
    name: 'Shonen manga',
    family: 'manga',
    prompt:
      'shonen manga page, energetic black ink, screentone shading, speed lines and impact frames, exaggerated reactions, dynamic camera angles',
    palettes: ['bw-accent', 'full-color'],
    moods: ['epic', 'battle', 'comeback', 'speed', 'rivalry', 'mecha'],
    lettering:
      'manga balloons with bold lettering, huge hand-drawn sound effects integrated into the art',
  },
  // Anime shounen's era styles (genre casting.json `style_by_era` assigns one by the lead's era).
  {
    id: 'shounen-classic',
    name: 'Classic shounen anime',
    family: 'manga',
    prompt:
      'late 1990s and 2000s shonen anime drawn as a color comic page, bold tapered black brush-pen outlines, flat cel colors with one hard shadow tone and sharp highlights, screentone dots in shadows and skies, spiky gravity-defying hair and big angular silhouettes, determined eyes and huge shouting mouths, comic reactions with sweat drops and anger marks, heavy speed lines, impact frames and bursting energy auras in bold flat color, simple backgrounds that drop away during action',
    palettes: ['full-color'],
    moods: ['battle', 'rivalry', 'comeback', 'training', 'anime', 'anime-shounen'],
    lettering:
      'manga-style balloons with bold lettering, jagged burst balloons for battle cries, attack names lettered huge across the panel, hand-drawn sound effects integrated into the art',
    backgrounds: {
      soft: 'Simple background behind the characters: a flat color field with screentone dots, kept sharp',
      'speed-lines': 'Heavy hand-drawn speed lines behind the characters, the figures kept sharp',
    },
  },
  {
    id: 'shounen-modern',
    name: 'Modern shounen anime',
    family: 'manga',
    prompt:
      'modern digital shonen anime drawn as a comic page, crisp clean line art with heavier outer contours, two-tone cel shading with sharp rim light, saturated colors, glowing energy effects in vivid hues wrapping attacks, weapons and auras, dynamic foreshortened action poses with bold motion smears, big expressive faces that snap to simple comic reactions for jokes, detailed but quieter sets behind the figures, figures standing out sharply in every panel',
    palettes: ['full-color'],
    moods: ['battle', 'rivalry', 'comeback', 'epic', 'anime', 'anime-shounen'],
    lettering:
      'clean anime-style balloons with thin borders, jagged burst balloons for battle cries, attack names lettered huge with a glow, outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the set in fewer, thinner lines and flat color, kept sharp, no blur',
      detailed: 'Detailed background in precise thin linework that stays quieter than the characters',
      'speed-lines': 'Speed lines behind the characters in the attack\'s glow color, the figures kept sharp',
    },
  },
  {
    id: 'manga-ink',
    name: 'Seinen manga',
    family: 'manga',
    prompt:
      'seinen manga page, detailed black ink linework, crosshatching and screentone, cinematic paneling, restrained, tense expressions',
    palettes: ['bw-accent', 'limited'],
    moods: ['tense', 'mystery', 'debugging', 'serious-as-a-joke'],
    lettering: 'clean manga lettering in balloons, sparse narration boxes',
  },
  {
    id: 'shojo',
    name: 'Shojo manga',
    family: 'manga',
    prompt:
      'shojo manga page, delicate fine linework, sparkle and flower screentones, big emotive eyes, soft pastel tones, panels that break their borders for emotional beats',
    palettes: ['limited', 'full-color'],
    moods: ['dramatic feelings', 'romance parody', 'wholesome', 'devotion'],
    lettering: 'elegant manga lettering, floating inner-monologue text, sparkly emphasis',
  },
  // Magical girl anime's era styles (genre casting.json `style_by_era` assigns one by the lead's era).
  {
    id: 'magical-girl-classic',
    name: 'Classic magical girl anime',
    family: 'manga',
    prompt:
      '1990s magical girl anime drawn as a color comic page, clean soft black ink outlines, flat cel colors in candy pastels with one shadow tone, big sparkling eyes with layered highlights, long flowing hair in bold sweeping shapes, sparkles, stars, ribbons and flower bursts framing transformation and attack poses, airbrushed glows only around magic, pastel backgrounds with big dots and soft color bands behind close-ups, comic reactions with sweat drops and puffed cheeks',
    palettes: ['full-color'],
    moods: ['transformation', 'friendship', 'wholesome', 'showdown', 'anime', 'anime-magical-girls'],
    lettering:
      'rounded manga-style balloons with thin borders, sparkly emphasis on shouted spell names, attack names lettered huge in ribbon shapes, hand-drawn sound effects in the art',
    backgrounds: {
      soft: 'Simple background behind the characters: a pastel color field with big dots and sparkles, kept sharp',
      'speed-lines': 'Radiating sparkle lines behind the characters in pastel colors, the figures kept sharp',
    },
  },
  {
    id: 'magical-girl-modern',
    name: 'Modern magical girl anime',
    family: 'manga',
    prompt:
      'modern digital magical girl anime drawn as a comic page, clean thin line art, bright saturated colors with two-tone cel shading and glossy highlights, glowing magic circles and ribbons of light in vivid colors, bold readable costume silhouettes with big bows, skirts and boots, large expressive eyes and clear acting, dynamic transformation and battle poses, figures standing out sharply from quieter detailed sets, comic reactions that snap to simple faces',
    palettes: ['full-color'],
    moods: ['transformation', 'friendship', 'epic', 'showdown', 'anime', 'anime-magical-girls'],
    lettering:
      'clean anime-style balloons with thin borders, glowing lettering on spell names, attack names lettered huge with a sparkle, outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the set in fewer, thinner lines and flat color, kept sharp, no blur',
      detailed: 'Detailed background in precise thin linework that stays quieter than the characters',
      'speed-lines': 'Radiating light lines behind the characters in the magic\'s color, the figures kept sharp',
    },
  },
  {
    id: 'chibi-anime',
    name: 'Chibi manga comedy',
    family: 'manga',
    prompt:
      'comedic chibi manga, super-deformed characters with big heads, sweat drops, anger marks and comic tears, simple screentone backgrounds, bold ink outlines',
    palettes: ['full-color', 'limited'],
    moods: ['silly', 'panic', 'small fix', 'cute'],
    lettering: 'rounded bubbly balloons, wobbly panic lettering',
  },
  {
    id: 'yonkoma',
    name: 'Yonkoma gag manga',
    family: 'manga',
    prompt:
      'yonkoma gag manga, clean simple ink linework, cute deformed characters, flat light tones, tidy rectangular panels',
    palettes: ['bw-accent', 'limited'],
    moods: ['gag', 'twist', 'everyday', 'deadpan'],
    lettering: 'small neat balloons, a quiet beat before the last-panel punchline',
  },
  {
    id: 'ligne-claire',
    name: 'Ligne claire',
    family: 'euro',
    prompt:
      'ligne claire European comic, clean uniform ink outlines, flat bright colors, detailed tidy backgrounds, no hatching',
    palettes: ['full-color'],
    moods: ['adventure', 'investigation', 'clever', 'travel'],
    lettering: 'neat hand lettering in clean rounded balloons',
  },
  // Caper's era styles (genre casting.json `style_by_era` assigns one by the lead's era).
  {
    id: 'caper-sixties',
    name: '1960s spy-fi comic',
    family: 'american',
    prompt:
      '1960s spy-fi and caper comic book page, clean confident ink line with stylish graphic shapes, sleek elegant figures with realistic proportions, no caricature, flat bold colors in mod orange, teal, mustard and cherry red, visible halftone dots in tints, op-art patterns and geometric color fields behind the figures, sleek gadgets, sports cars and villain lairs drawn in crisp line, dramatic poses with a wink of humor',
    palettes: ['full-color'],
    moods: ['spy', 'heist', 'retro', 'clever', 'caper'],
    lettering:
      'stylish hand-lettered all-caps dialogue in white balloons, bold typewriter captions stamped like dossiers, words in the scene lettered large on vault doors, casino signs and gadget tags, huge outlined sound effects',
    backgrounds: {
      soft: 'Simple background behind the characters: one flat mod color field with a bold geometric pattern, kept sharp',
      detailed: 'Detailed background in crisp ink and flat printed color',
    },
  },
  {
    id: 'caper-modern',
    name: 'Modern caper comic',
    family: 'american',
    prompt:
      'modern caper and spy comic book art, crisp clean black ink outlines, stylish realistic characters with confident poses and sharp expressive faces, no caricature, digital coloring in flat base colors with hard cel shadows, cool teal and warm amber lighting, laser grids and gadget lights glowing bright, sleek vaults, casinos and city rooftops in thinner quieter line behind the figures, bold speed lines and tilted angles in the chase',
    palettes: ['full-color'],
    moods: ['spy', 'heist', 'clever', 'chase', 'caper'],
    lettering:
      'all-caps comic lettering in white balloons with thin black borders, sleek caption boxes with a time stamp, words in the scene lettered large on vault doors, blueprints and casino signs, huge outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the set in fewer, thinner lines and flat color, kept sharp, no blur',
      detailed: 'Detailed background in precise thin linework that stays quieter than the characters',
      'speed-lines': 'Speed lines behind the characters, ruled straight and clean, the figures kept sharp',
    },
  },
  {
    id: 'euro-humor',
    name: 'Franco-Belgian humor',
    family: 'euro',
    prompt:
      'Franco-Belgian humor comic, round bouncy cartoon characters with big noses, lively brush ink, bright flat colors, busy funny background details',
    palettes: ['full-color'],
    moods: ['slapstick', 'chaos', 'escalation', 'ensemble'],
    lettering:
      'lively hand lettering in rounded balloons, onomatopoeia drawn into the scene',
  },
  // Wild West's era styles (genre casting.json `style_by_era` assigns one by the lead's era).
  {
    id: 'western-classic',
    name: 'Classic western comic',
    family: 'american',
    prompt:
      'classic western comic book page, bold clean brush inks, rugged figures with realistic anatomy and squinting weathered faces, no caricature, flat four-color process coloring in dusty ochre, sky blue, red rock and sage green, visible halftone dots in skies, wide desert vistas with mesas and cacti in clear line behind the figures, wooden frontier towns with big lettered signs, dramatic stances and galloping horses',
    palettes: ['full-color'],
    moods: ['showdown', 'adventure', 'retro', 'frontier', 'wild-west'],
    lettering:
      'hand-lettered all-caps comic lettering in white balloons, rope-bordered narration boxes, words in the scene lettered large on saloon signs, wanted posters and telegraph forms, huge outlined sound effects',
    backgrounds: {
      soft: 'Simple background behind the characters: one flat printed desert-sky color field with a distant mesa line, kept sharp',
      detailed: 'Detailed frontier town background in clean ink and flat printed color',
    },
  },
  {
    id: 'western-spaghetti',
    name: 'Spaghetti western comic',
    family: 'american',
    prompt:
      'spaghetti western comic page, sun-blasted high-contrast inks with deep black shadows under hat brims, extreme close-ups of squinting eyes cut against small figures on vast empty desert, gritty textured linework, a hot palette of burnt orange, bleached yellow and dusty brown, wide panoramic panels, dust devils and heat shimmer drawn as rippling lines, long tense stare-downs',
    palettes: ['full-color', 'limited'],
    moods: ['showdown', 'tense', 'deadpan', 'frontier', 'wild-west'],
    lettering:
      'sparse hand-lettered dialogue in tight white balloons, sun-bleached caption boxes, words in the scene lettered large on wanted posters, coffins and saloon signs, a few huge outlined sound effects',
    backgrounds: {
      soft: 'Background reduced to an empty sun-bleached desert and sky, kept sharp',
      detailed: 'Detailed dusty town background in gritty textured ink',
    },
  },
  {
    id: 'sunday-strip',
    name: 'Sunday funnies',
    family: 'newspaper',
    prompt:
      'classic Sunday newspaper comic strip, simple expressive cartoon characters, warm flat colors, confident brush outlines, slight newsprint texture',
    palettes: ['full-color', 'limited'],
    moods: ['gag', 'everyday', 'relatable', 'small fix'],
    lettering: 'friendly hand-lettered balloons',
  },
  // Developer humor's house look (genre.md styleMix): the Tracetoon homepage comics, so
  // readers see themselves; never the stick figures many developer strips use.
  {
    id: 'developer-strip',
    name: 'Developer humor strip',
    family: 'webcomic',
    prompt:
      'modern developer humor comic page, thick confident black outlines with rounded ends, bright cel-shaded color with one hard shadow tone, very expressive cartoon faces with big eyes, wide grins, gritted teeth and sweat drops, real proportions slightly stylized with big heads and hands, no stick figures, everyday developer gear drawn large and readable: laptops, hoodies, headphones, mugs, sticky notes and big glowing monitors, each panel on one bright flat color field with radiating burst lines behind the reaction, simple desks and rooms in thinner line behind the characters',
    palettes: ['full-color'],
    moods: ['gag', 'relatable', 'deadpan', 'everyday', 'developer-humor'],
    lettering:
      'bold rounded hand lettering in white balloons with thick black borders, cream caption boxes with big hand-lettered titles, words on screens, sticky notes and signs lettered large, punchy sound effects',
    backgrounds: {
      soft: 'Simple background behind the characters: one bright flat color field with a few radiating burst lines, kept sharp',
      detailed: 'Detailed desk and room in thinner line that stays quieter than the characters',
    },
  },
  // Developer humor's style mix also draws three developer-comic looks (genre.md styleMix).
  {
    id: 'dev-stick-figure',
    name: 'Stick-figure dev strip',
    family: 'webcomic',
    prompt:
      'stick-figure webcomic page: every character, whatever the script describes, is drawn as a stick figure with a plain round circle head, single black lines for the body, arms and legs, and dot eyes, and each description becomes at most one bold accessory drawn large (a beard, a tie, a headset, a hood, a mug), never clothes, hairstyles and shading on a body; machines and props as plain line drawings (a laptop, a server rack, a whiteboard); plain white panels with thin black borders, lots of empty white space, black ink with one accent color, deadpan timing with a quiet beat before the punchline',
    palettes: ['bw-accent'],
    moods: ['deadpan', 'dry humor', 'gag', 'developer-humor'],
    lettering:
      'neat hand-lettered text near each speaker with a short tail line, plain white balloons with thin borders, a short hand-lettered title above the strip',
    backgrounds: {
      soft: 'Plain white background behind the figures, kept sharp',
      detailed: 'A few plain line objects behind the figures, the rest left white',
    },
  },
  {
    id: 'dev-office-strip',
    name: 'Office newspaper strip',
    family: 'newspaper',
    prompt:
      'classic newspaper office comic strip in thin even black ink with no shading, pale flat colors (beige, pale blue, pale yellow) on white, every character drawn as an exaggerated deadpan cartoon with an oversized head, a small body, an odd hair shape and half-lidded eyes, plain cubicle partitions, meeting tables and desk monitors behind them, stiff poses, small mouths, the punchline delivered without expression in the last panel',
    palettes: ['full-color', 'limited'],
    moods: ['deadpan', 'satire', 'dry humor', 'developer-humor'],
    lettering:
      'hand-lettered all-caps dialogue in simple white balloons, the last panel line kept the shortest, words on whiteboards and memos lettered large',
    backgrounds: {
      soft: 'Simple background behind the characters: a plain cubicle wall in one flat pale color, kept sharp',
      detailed: 'Plain office furniture in thin even line that stays quieter than the characters',
    },
  },
  {
    id: 'dev-flat-vector',
    name: 'Flat vector dev comic',
    family: 'webcomic',
    prompt:
      'flat vector developer webcomic page, clean geometric shapes with no outlines, flat pastel colors with soft single-tone shadows, simple expressive faces with dot eyes and big mouths, rounded friendly characters, glowing laptop and monitor screens as bright color blocks, tidy minimal offices and server rooms, generous white margins between panels',
    palettes: ['full-color'],
    moods: ['gag', 'relatable', 'dry humor', 'developer-humor'],
    lettering:
      'clean rounded lettering in white balloons, short punchy lines, a bold caption box for the title, words on screens and sticky notes lettered large',
    backgrounds: {
      soft: 'Simple background behind the characters: one flat pastel color field, kept sharp',
      detailed: 'Minimal flat office shapes behind the characters, quieter than the figures',
    },
  },
  {
    id: 'editorial-cartoon',
    name: 'Editorial cartoon',
    family: 'newspaper',
    prompt:
      'newspaper editorial cartoon, scratchy pen-and-ink crosshatching, exaggerated original figures, words written on the objects that matter, single gray wash',
    palettes: ['bw-accent'],
    moods: ['commentary', 'irony', 'big picture', 'satire'],
    lettering:
      'hand-lettered words on objects in the scene, a short caption under the drawing',
  },
  // Wasteland's era styles (genre casting.json `style_by_era` assigns one by the lead's era).
  {
    id: 'wasteland-eighties',
    name: '1980s wasteland comic',
    family: 'american',
    prompt:
      '1980s wasteland comic book page, gritty scratchy pen inks with heavy crosshatching and big spotted blacks, rugged figures with realistic anatomy and grimy determined faces, no caricature, a sun-scorched palette of rust orange, sand, faded teal and black, visible halftone dots in skies, spiked vehicles and scrap forts drawn in chunky detailed line, dust clouds and exhaust in bold shapes, high-speed chase poses',
    palettes: ['full-color'],
    moods: ['adventure', 'chase', 'retro', 'scrappy', 'post-apocalyptic'],
    lettering:
      'hand-lettered all-caps comic lettering in white balloons, rusty-metal caption boxes, words in the scene spray-painted large on scrap walls, road signs and vehicle doors, huge outlined sound effects',
    backgrounds: {
      soft: 'Simple background behind the characters: one flat printed sand-and-sky color field, kept sharp',
      detailed: 'Detailed scrap and desert background in gritty ink and flat printed color',
    },
  },
  {
    id: 'wasteland-modern',
    name: 'Modern wasteland comic',
    family: 'american',
    prompt:
      'modern wasteland adventure comic book art, clean confident black ink outlines with heavier outer contours, expressive characters with lively comic acting, no caricature, digital coloring with hard cel shadows in a bright desert palette of orange sand, teal sky and chrome, rusted machines and overgrown ruins in thinner quieter line behind the figures, dynamic action with bold speed lines and dust bursts',
    palettes: ['full-color'],
    moods: ['adventure', 'chase', 'epic', 'scrappy', 'post-apocalyptic'],
    lettering:
      'all-caps comic lettering in white balloons with thin black borders, stenciled caption boxes, words in the scene spray-painted large on scrap walls, road signs and vault doors, huge outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the ruins in fewer, thinner lines and flat color, kept sharp, no blur',
      detailed: 'Detailed background in precise thin linework that stays quieter than the characters',
      'speed-lines': 'Speed lines behind the characters with a dust trail, the figures kept sharp',
    },
  },
  {
    id: 'magazine-cartoon',
    name: 'Magazine gag cartoon',
    family: 'newspaper',
    prompt:
      'sophisticated magazine gag cartoon, loose confident pen line, light gray wash, understated deadpan characters',
    palettes: ['bw-accent'],
    moods: ['dry wit', 'understatement', 'one-liner'],
    lettering:
      'a single typeset caption beneath the drawing, set in quotes when someone speaks',
  },
  {
    id: 'webtoon',
    name: 'Full-color webtoon',
    family: 'webcomic',
    prompt:
      'full-color webtoon, clean digital lineart, soft gradient cel shading, glossy modern characters, big reaction close-ups, generous space between panels',
    palettes: ['full-color'],
    moods: ['drama', 'reaction', 'slow reveal', 'vertical'],
    lettering: 'clean digital balloons, oversized reaction text',
  },
  // Pirates' era styles (genre casting.json `style_by_era` assigns one by the lead's era).
  {
    id: 'pirates-golden',
    name: 'Golden-age swashbuckler comic',
    family: 'american',
    prompt:
      'golden-age swashbuckler adventure comic book page, bold confident brush inks, dashing heroic figures with realistic anatomy and expressive faces, no caricature, flat four-color process coloring in deep sea blues, sail whites, treasure golds and crimson, visible halftone dots in skies and seas, tall ships with billowing sails and rigging in clear line, dramatic poses on yardarms and gangplanks, rolling waves drawn in bold curls',
    palettes: ['full-color'],
    moods: ['adventure', 'treasure', 'retro', 'swashbuckling', 'pirates'],
    lettering:
      'hand-lettered all-caps comic lettering in white balloons, parchment-colored narration boxes, words in the scene lettered large on treasure maps, wanted posters and tavern signs, huge outlined sound effects',
    backgrounds: {
      soft: 'Simple background behind the characters: one flat printed sea-and-sky color field, kept sharp',
      detailed: 'Detailed ship and harbor background in bold ink and flat printed color',
    },
  },
  {
    id: 'pirates-modern',
    name: 'Modern pirate comic',
    family: 'american',
    prompt:
      'modern pirate adventure comic book art, clean confident black ink outlines with heavier outer contours, weathered expressive characters with lively comic acting, no caricature, rich digital coloring with hard cel shadows, glowing lantern light and moonlit seas, detailed ships, rigging and docks in thinner quieter line behind the figures, dynamic swinging and sword-clanging action with bold speed lines',
    palettes: ['full-color'],
    moods: ['adventure', 'treasure', 'epic', 'swashbuckling', 'pirates'],
    lettering:
      'all-caps comic lettering in white balloons with thin black borders, weathered parchment caption boxes, words in the scene lettered large on treasure maps, wanted posters and crates, huge outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the ship in fewer, thinner lines and flat color, kept sharp, no blur',
      detailed: 'Detailed background in precise thin linework that stays quieter than the characters',
      'speed-lines': 'Speed lines behind the characters, ruled clean in the color of the sea, the figures kept sharp',
    },
  },
  {
    id: 'saturday-cartoon',
    name: '90s Saturday-morning cartoon',
    family: 'american',
    prompt:
      '1990s Saturday-morning TV cartoon look drawn as a comic, thick outlines, angular stylized characters, saturated flat colors, squash-and-stretch expressions',
    palettes: ['full-color'],
    moods: ['zany', 'chaos', 'slapstick', 'villain plan'],
    lettering: 'chunky cartoon lettering in bold balloons, loud sound effects',
  },
  {
    id: 'noir',
    name: 'Noir graphic novel',
    family: 'american',
    prompt:
      'noir graphic novel, heavy black ink shadows, venetian-blind light, rain, chiaroscuro, trench coats',
    palettes: ['bw-accent', 'limited'],
    moods: ['mystery', 'debugging', 'investigation', 'confession', 'noir-detective', 'caper'],
    lettering: 'typewriter caption boxes with hard-boiled narration, tight balloons',
  },
  // Noir detective's era styles (genre casting.json `style_by_era` assigns one by the lead's era).
  {
    id: 'noir-classic',
    name: 'Classic noir comic',
    family: 'american',
    prompt:
      '1940s and 1950s crime comic book page, heavy black brush inks with deep shadows and stark contrast, venetian-blind light falling across figures in hard stripes, realistic hard-boiled faces with no caricature, black ink and grey wash on cream newsprint with one accent color per scene, rain in ruled ink lines, streetlamps throwing hard cones of light, fedoras and trench coats in strong silhouettes, cars, neon and fire escapes drawn in bold line',
    palettes: ['limited', 'bw-accent'],
    moods: ['mystery', 'investigation', 'confession', 'retro', 'noir-detective'],
    lettering:
      'typewriter-style narration in cream caption boxes, hand-lettered all-caps dialogue in tight white balloons, words in the scene lettered large on frosted office doors, neon signs and newspaper headlines',
    backgrounds: {
      soft: 'Simple background behind the characters: deep black shadow with one shape of light, kept sharp',
      detailed: 'Detailed city background in heavy brush ink and grey wash',
    },
  },
  {
    id: 'noir-neo',
    name: 'Neo-noir graphic novel',
    family: 'american',
    prompt:
      'neo-noir graphic novel art, bold high-contrast inks with big shapes of solid black and white, figures in stark silhouettes, realistic faces carved by strong shadows, no caricature, black and white with one saturated accent color per scene, rain and neon reflected on wet streets, extreme angles and dramatic close-ups, sparse backgrounds dropped to black behind the characters',
    palettes: ['bw-accent', 'limited'],
    moods: ['mystery', 'investigation', 'tense', 'confession', 'noir-detective'],
    lettering:
      'hard-boiled narration in black caption boxes with white lettering, tight white balloons, words in the scene lettered large on neon signs, office doors and headlines, stark sound effects',
    backgrounds: {
      soft: 'Background dropped to solid black behind the characters, kept sharp',
      detailed: 'Detailed city background in bold high-contrast ink',
    },
  },
  {
    id: 'space-opera',
    name: 'Space-opera comic',
    family: 'euro',
    prompt:
      'inked European science-fiction comic, clean confident line, bold flat colors, sweeping starships and alien vistas, grounded proportions, cinematic wide shots, quiet backgrounds behind dialogue',
    palettes: ['full-color', 'limited'],
    moods: ['sci-fi', 'space', 'epic', 'space-opera'],
    lettering:
      'clean uppercase comic lettering in white balloons, words in the scene lettered large on hull markings, crates and door signs, bold sound effects',
  },
  // Space opera's era styles (genre casting.json `style_by_era` assigns one by the lead's era):
  // drawn comics in the look of the space-saga comics of each era (round 24's probes; the
  // classic look follows a 1977 newsstand issue: yellowed newsprint, loose brush inks).
  {
    id: 'space-modern',
    name: 'Modern space-saga comic',
    family: 'american',
    prompt:
      'modern space-saga comic book art, confident clean black ink outlines with heavier outer contours and fine interior lines, realistic anatomy and carefully drawn faces with clear natural expressions, no caricature, bold spotted blacks and clean silhouettes, digital comic coloring in flat base colors with hard-edged cel shadows on figures, soft gradients only in skies, haze and glows, glowing colored linework on energy beams, engines and screens, machinery and architecture in precise thinner, slightly desaturated linework behind the characters, rim light separating each figure from the background, one dominant mood color per scene, deep shadows and darker sets with figures and faces lit brighter so they read at a glance, action beats inked with the same energy as the line work: bold ruled speed lines, impact bursts with flying debris and figures leaning hard into the motion',
    palettes: ['full-color'],
    moods: ['sci-fi', 'space', 'epic', 'space-opera'],
    lettering:
      'all-caps comic lettering in white oval balloons with thin black borders, jagged burst balloons for shouts, rectangular caption boxes, words in the scene lettered large on hull stencils, crates and door signs, huge outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the set in fewer, thinner lines and flat muted color, kept sharp, no blur',
      detailed: 'Detailed background in precise thin linework that stays quieter than the characters',
      'speed-lines': 'Speed lines behind the characters, ruled straight and clean in the scene\'s mood color, the figures kept sharp',
    },
  },
  {
    id: 'space-classic',
    name: 'Classic space-saga comic',
    family: 'american',
    prompt:
      '1970s newsstand comic book page printed on yellowed newsprint, loose energetic brush-and-pen inks with heavy feathering, scratchy crosshatched shadows and big spotted blacks, theatrical action poses and emotive drawn faces with realistic anatomy, no caricature, flat four-color process coloring in muted teal, violet, mustard, rust and pink, slightly off-register, flat color fields behind the figures, visible halftone dots in light tints, no gradients, starships in bold inked line',
    palettes: ['full-color'],
    moods: ['sci-fi', 'space', 'retro', 'epic', 'space-opera'],
    lettering:
      'hand-lettered all-caps comic lettering with bold italic emphasis words, cream balloons with black borders, yellow-orange narration captions, words in the scene stenciled large on hulls, crates and blast doors, huge outlined multicolor sound effects bursting over the art',
    backgrounds: {
      soft: 'Simple background behind the characters: one flat printed color field with a few inked lines',
      detailed: 'Detailed background in loose brush-and-pen ink and flat printed color',
    },
  },
  // Anime sci-fi's era styles (genre casting.json `style_by_era` assigns one by the lead's era).
  // Probed in round 28 (retro funniest, modern clearest); each era keeps its own look.
  {
    id: 'anime-scifi-retro',
    name: 'Retro anime sci-fi',
    family: 'manga',
    prompt:
      'late 1970s and 1980s television anime science fiction drawn as a comic page, thick even black outlines, hand-inked cel shading in two flat tones, saturated primary colors on uniforms and machines, airbrushed gradients only in starfields, engine glows and explosions, angular faces with large glossy eyes and sharp highlights, chunky hard-edged mechanical design with visible panel lines and rivets, hand-drawn speed lines and impact flashes, figures clear against simple backgrounds',
    palettes: ['full-color'],
    moods: ['sci-fi', 'space', 'mecha', 'anime', 'retro', 'anime-scifi'],
    lettering:
      'clean anime-style balloons with thin borders, bold block captions, words in the scene stenciled large on hulls, hangar walls and launch decks, huge hand-drawn sound effects bursting over the art',
    backgrounds: {
      soft: 'Simple background behind the characters: a flat color field with a few clean lines, kept sharp',
      'speed-lines': 'Hand-drawn speed lines behind the characters in bold strokes, the figures kept sharp',
    },
  },
  {
    id: 'anime-scifi-nineties',
    name: 'Nineties anime sci-fi',
    family: 'manga',
    prompt:
      '1990s cel anime science fiction drawn as a comic page, crisp fine black ink lines, flat cel colors with one hard shadow tone and a small highlight, muted palettes of teal, amber and dusty red, lanky realistic proportions and expressive faces with smaller eyes, lived-in ships, grimy machinery and cluttered hangars in thinner line behind the characters, strong silhouettes, deadpan acting in close-ups and loose energetic action poses',
    palettes: ['full-color'],
    moods: ['sci-fi', 'space', 'mecha', 'anime', 'noir', 'anime-scifi'],
    lettering:
      'clean anime-style balloons, small caption boxes, words in the scene lettered large on hull markings, bounty posters and warning signs, bold hand-drawn sound effects in the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the set in fewer, thinner lines and flat muted color, kept sharp, no blur',
      'speed-lines': 'Clean speed lines behind the characters in the scene\'s main color, the figures kept sharp',
    },
  },
  {
    id: 'anime-scifi-modern',
    name: 'Modern anime sci-fi',
    family: 'manga',
    prompt:
      'modern digital anime science fiction drawn as a comic page, clean thin uniform line art, two-tone cel shading with crisp rim highlights, bright clean colors, glowing light on thrusters, beam weapons and screens, sleek machines with sharp panel lines and glowing joints, large expressive eyes and clear acting, dynamic foreshortened action poses, figures standing out sharply from detailed but quieter sets',
    palettes: ['full-color'],
    moods: ['sci-fi', 'space', 'mecha', 'anime', 'epic', 'anime-scifi'],
    lettering:
      'clean anime-style balloons with thin borders, sleek caption boxes, words in the scene lettered large on hull plating, hangar banners and launch gantries, huge outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the set in fewer, thinner lines and flat color, kept sharp, no blur',
      detailed: 'Detailed background in precise thin linework that stays quieter than the characters',
      'speed-lines': 'Speed lines behind the characters, ruled straight and clean, the figures kept sharp',
    },
  },
  // Cyberpunk's era styles (genre casting.json `style_by_era` assigns one by the lead's era).
  {
    id: 'cyberpunk-retro',
    name: 'Retro cyberpunk comic',
    family: 'american',
    prompt:
      '1980s and early 1990s cyberpunk comic book page, gritty brush-and-pen inks with heavy blacks and crosshatched shadows, hard-edged realistic figures with no caricature, flat process coloring in hot magenta, electric cyan and sodium orange over deep blue-black, neon light drawn as flat bright halos, rain in ruled ink lines, towering cluttered cityscapes with huge signs and hanging cables behind the figures, chrome drawn with bold white highlights',
    palettes: ['full-color'],
    moods: ['sci-fi', 'noir', 'retro', 'tense', 'cyberpunk'],
    lettering:
      'hand-lettered all-caps comic lettering in white balloons, boxy green-on-black caption boxes, words in the scene lettered large on neon signs, shop shutters and corporate towers, huge outlined sound effects',
    backgrounds: {
      soft: 'Simple background behind the characters: a flat dark color field with a few neon signs drawn as bright shapes',
      detailed: 'Detailed city background in gritty ink and flat printed color',
    },
  },
  {
    id: 'cyberpunk-anime',
    name: 'Anime cyberpunk',
    family: 'manga',
    prompt:
      '1990s cel anime cyberpunk drawn as a comic page, crisp fine black lines, flat cel colors with one hard shadow tone and sharp highlights, moody palettes of teal, violet and amber with neon pink accents, realistic proportions and serious faces with smaller eyes, dense city towers, cables and machinery in thinner line behind the characters, glowing screens and signs, motorcycle light trails streaking across the panel',
    palettes: ['full-color'],
    moods: ['sci-fi', 'anime', 'noir', 'tense', 'cyberpunk'],
    lettering:
      'clean anime-style balloons with thin borders, small caption boxes, words in the scene lettered large on neon signs, warning stencils and building screens, bold hand-drawn sound effects in the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the set in fewer, thinner lines and flat muted color, kept sharp, no blur',
      'speed-lines': 'Light-trail speed lines behind the characters in neon colors, the figures kept sharp',
    },
  },
  {
    id: 'cyberpunk-modern',
    name: 'Modern cyberpunk comic',
    family: 'american',
    prompt:
      'modern cyberpunk comic book art, confident clean black ink outlines with heavier outer contours, realistic anatomy and expressive faces, no caricature, digital coloring with hard-edged cel shadows and glowing neon rim light in magenta, cyan and yellow, chrome implants with sharp bright highlights, rain-slick streets reflecting signs, dense city sets in thinner desaturated line behind the figures, dynamic action poses with bold ruled speed lines and impact bursts',
    palettes: ['full-color'],
    moods: ['sci-fi', 'noir', 'tense', 'epic', 'cyberpunk'],
    lettering:
      'all-caps comic lettering in white balloons with thin black borders, glitchy digital caption boxes, words in the scene lettered large on neon signs, holo billboards and shop shutters, huge outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the set in fewer, thinner lines and flat dark color, kept sharp, no blur',
      detailed: 'Detailed city background in precise thin linework that stays quieter than the characters',
      'speed-lines': 'Speed lines behind the characters, ruled straight in a neon color, the figures kept sharp',
    },
  },
  {
    id: 'fantasy-adventure',
    name: 'Fantasy adventure comic',
    family: 'american',
    prompt:
      'inked fantasy adventure comic book, heroic poses, castles, dungeons and enchanted forests, rich flat coloring with dramatic torchlight',
    palettes: ['full-color'],
    moods: ['quest', 'fantasy', 'dungeon', 'fantasy-quest'],
    lettering:
      'classic comic lettering in balloons, parchment caption boxes, carved-rune signs in the scene',
  },
  // Fantasy quest's era styles (genre casting.json `style_by_era` assigns one by the lead's era).
  {
    id: 'fantasy-classic',
    name: 'Classic fantasy comic',
    family: 'american',
    prompt:
      '1970s and 1980s fantasy adventure comic book page, bold brush inks with heavy feathering and big spotted blacks, heroic figures with realistic anatomy and weathered expressive faces, no caricature, flat four-color process coloring in earthy greens, golds, crimson and deep blue, visible halftone dots in light tints, torchlit dungeons, craggy castles and twisted forests in loose inked line, monsters drawn big and scaly, dramatic heroic poses and flaring torchlight',
    palettes: ['full-color'],
    moods: ['quest', 'fantasy', 'dungeon', 'retro', 'fantasy-quest'],
    lettering:
      'hand-lettered all-caps comic lettering in white balloons, parchment-colored narration boxes, words in the scene carved large on gates, signposts and tavern boards, huge outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simple background behind the characters: one flat printed color field with a few inked lines',
      detailed: 'Detailed background in loose brush ink and flat printed color',
    },
  },
  {
    id: 'fantasy-modern',
    name: 'Modern fantasy comic',
    family: 'american',
    prompt:
      'modern fantasy comic book art, clean confident black ink outlines with heavier outer contours, expressive characters with clear acting and lively comic timing, realistic proportions, no caricature, rich digital coloring with two-tone cel shading, warm torchlight and glowing magic in vivid hues, detailed but quieter castles, forests and taverns behind the figures, dynamic action poses with spell bursts and sweeping sword arcs, monsters with big readable shapes',
    palettes: ['full-color'],
    moods: ['quest', 'fantasy', 'dungeon', 'epic', 'fantasy-quest'],
    lettering:
      'all-caps comic lettering in white balloons with thin black borders, parchment caption boxes, words in the scene carved large on gates, signposts and tavern boards, huge outlined sound effects bursting over the art',
    backgrounds: {
      soft: 'Simplified background behind the characters: the set in fewer, thinner lines and flat color, kept sharp, no blur',
      detailed: 'Detailed background in precise thin linework that stays quieter than the characters',
      'speed-lines': 'Speed lines behind the characters in the spell\'s glow color, the figures kept sharp',
    },
  },
  {
    id: 'anime-fantasy',
    name: 'Fantasy anime',
    family: 'manga',
    prompt:
      'full-color fantasy anime, clean cel shading, cinematic composition, expressive anime faces and comic reactions, restrained glow that never competes with the lettering',
    palettes: ['full-color'],
    moods: ['fantasy', 'isekai', 'quest', 'cozy', 'level up', 'anime-fantasy'],
    lettering:
      'clean anime-style balloons, glowing fantasy status windows as captions, hand-drawn sound effects in the art',
  },
  // Retro video game's era styles (genre casting.json `style_by_era` assigns one by the lead's era).
  {
    id: 'retro-eightbit',
    name: '8-bit game comic',
    family: 'webcomic',
    prompt:
      '8-bit video game role-playing game drawn as a pixel-art comic page, chunky square pixels in a limited palette of about sixteen flat colors with no gradients, big-headed sprite characters with bold black pixel outlines and big readable eyes, tile-based grass, stone and water backgrounds in repeating pixel tiles, each panel framed like an old game screen with a thick border, simple blocky pixel effects for spells, hits and treasure sparkles, strong clear silhouettes',
    palettes: ['limited', 'full-color'],
    moods: ['quest', 'level up', 'boss fight', 'retro', 'retro-rpg'],
    lettering:
      'pixel-font dialogue in black text windows with a white border, menu boxes with a pointing arrow cursor, item names and damage numbers popping up in pixel digits, big blocky pixel sound effects',
    backgrounds: {
      soft: 'Simple background behind the characters: one flat color field with a row of pixel tiles, kept sharp',
      detailed: 'Detailed background in repeating pixel tiles that stays quieter than the sprites',
    },
  },
  {
    id: 'retro-sixteenbit',
    name: '16-bit game comic',
    family: 'webcomic',
    prompt:
      '16-bit video game role-playing game drawn as a pixel-art comic page, crisp detailed pixels in a rich palette with dithered shading, expressive sprite characters with larger proportions and clear faces, lush tile-based towns, forests and dungeons with layered backgrounds, bright pixel spell effects and glowing treasure, battle panels framed like a turn-based menu screen, clean panel borders',
    palettes: ['full-color'],
    moods: ['quest', 'level up', 'boss fight', 'epic', 'retro-rpg'],
    lettering:
      'pixel-font dialogue in blue gradient text windows with a silver border, menu boxes with a hand cursor, item names and damage numbers popping up in pixel digits, big pixel sound effects',
    backgrounds: {
      soft: 'Simple background behind the characters: one flat color field with a few pixel tiles, kept sharp',
      detailed: 'Detailed background in layered pixel tiles that stays quieter than the sprites',
    },
  },
  {
    id: 'pixel-16bit',
    name: 'Pixel comic',
    family: 'webcomic',
    prompt:
      'pixel-art comic, crisp 16-bit pixels, clear panel borders, chunky expressive sprites, video-game UI framing',
    palettes: ['limited', 'full-color'],
    moods: ['quest', 'level up', 'boss fight', 'retro', 'retro-rpg'],
    lettering: 'pixel-font RPG dialogue boxes',
  },
];

/**
 * Presets from earlier releases. Old scripts that name them still expand to
 * the same prompt; they are no longer offered or picked on reroll.
 */
const LEGACY_STYLES: Style[] = [
  [
    'space-anime',
    'full-color space anime in the 1980s and 1990s tradition, grounded proportions and expressive but never exaggerated faces, clean cel shading under deep space blues, cinematic framing, mechanical detail on ships kept quiet behind dialogue, restrained glow that never competes with the lettering',
    'clean anime-style balloons, words in the scene lettered large on hull markings and hangar signs, hand-drawn sound effects in the art',
    ['full-color'],
  ],
  [
    'mecha-anime',
    'mecha anime style, detailed robots and cockpits, holographic HUD panels, cinematic lighting',
    'HUD labels and readouts on screens, condensed sci-fi headline',
    ['full-color', 'bw-accent'],
  ],
  [
    'rubber-hose',
    '1930s rubber-hose cartoon, bendy limbs, pie-cut eyes, white gloves, sepia film grain, bouncy motion',
    'vintage title card lettering, bouncy balloons',
    ['limited', 'duotone'],
  ],
  [
    'storybook-watercolor',
    "children's storybook watercolor illustration, soft washes, pencil linework, gentle light",
    'handwritten storybook captions, whimsical headline',
    ['full-color'],
  ],
  [
    'claymation',
    'stop-motion claymation diorama, plasticine characters with fingerprints, miniature set, soft studio lighting',
    'cut-paper signs and labels in the set, chunky headline',
    ['full-color'],
  ],
  [
    'risograph',
    'risograph-printed zine, two overprinted ink colors, grainy texture, slight misregistration, bold shapes',
    'chunky grotesque type, stamped labels',
    ['duotone'],
  ],
  [
    'pulp-scifi',
    '1950s pulp science fiction magazine art, ray guns, rocket fins, painted gouache, dramatic sky',
    'pulp magazine cover headline, starburst blurbs',
    ['full-color', 'limited'],
  ],
  [
    'ukiyo-e',
    'Japanese ukiyo-e woodblock print, flat color areas, carved outlines, stylized waves and clouds, washi paper texture',
    'vertical cartouche labels, brush headline',
    ['limited'],
  ],
  [
    'atomic-flat',
    'mid-century modern illustration, atomic-age shapes, flat geometric characters, starbursts, cream background',
    'retro display type, small caption labels',
    ['limited', 'full-color'],
  ],
  [
    'blueprint',
    'technical blueprint, white linework on cyan blueprint paper, callouts, dimension lines, exploded views',
    'drafting stencil labels and callouts, title block headline',
    ['duotone'],
  ],
  [
    'vaporwave',
    'vaporwave aesthetic, neon pink and cyan, synthwave sun, chrome text, grid horizon, retro computer windows',
    'chrome and neon headline, window-title labels',
    ['full-color'],
  ],
].map(([id, prompt, lettering, palettes]) => ({
  id: id as string,
  name: id as string,
  family: 'custom' as StyleFamily,
  prompt: prompt as string,
  // The palettes each preset had, so old scripts keep their default palette.
  palettes: palettes as Palette[],
  moods: [],
  lettering: lettering as string,
}));

export const styleById = (id: string | undefined) =>
  STYLES.find((s) => s.id === id) ?? LEGACY_STYLES.find((s) => s.id === id);

/** Style presets other than `current`, least recently used first. */
export function freshStyles(recent: string[] = [], current?: string): Style[] {
  const pool = STYLES.filter((s) => s.id !== current);
  return [
    ...pool.filter((s) => !recent.includes(s.id)),
    ...pool.filter((s) => recent.includes(s.id)),
  ];
}

/** The style block for a prompt: a preset's tested prompt, or the text as written. */
export function styleText(style: string): string {
  return styleById(style)?.prompt ?? style.trim();
}

/** A style's own wording for a panel background, when it has one. */
export function styleBackground(style: string, background: PanelBackground): string | undefined {
  return styleById(style)?.backgrounds?.[background];
}

/** Lettering direction for a style: the preset's, or a neutral default. */
export function styleLettering(style: string): string {
  return (
    styleById(style)?.lettering ??
    'hand-lettered comic text in speech balloons and caption boxes that suits the art, easy to read at pull-request width'
  );
}

const NON_COMIC_MEDIUM =
  /\b(3d|cgi|render(ed)?|clay|claymation|plasticine|diorama|plush|toy|figurine|watercolou?r|gouache|oil paint|painted|picture[- ]book|storybook|photo(graph|real)?|stop[- ]motion|papercraft|paper[- ]cut)/i;

/**
 * Whether the style, or the user's explicit request, asks for a non-comic
 * medium (3D, clay, painting). Then the "must look like an inked comic" guard
 * is left out of the prompt, so it never contradicts what was asked for.
 */
export function wantsNonComicMedium(style: string, request?: string): boolean {
  return NON_COMIC_MEDIUM.test(styleText(style)) || NON_COMIC_MEDIUM.test(request ?? '');
}

/** How a palette reads in a prompt. */
export function paletteText(palette: Palette, accent?: string): string {
  switch (palette) {
    case 'bw-accent':
      return `black and white with a single accent color (${accent ?? 'red'}) used sparingly for emphasis`;
    case 'duotone':
      return `two-color print (${accent ? `black and ${accent}` : 'two inks'})`;
    case 'limited':
      return 'limited palette of 3 to 4 colors';
    default:
      return 'full color';
  }
}
