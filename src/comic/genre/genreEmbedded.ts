/**
 * The built-in genres compressed into a packaged build: the genrePayload macro
 * runs when Bun bundles or compiles Tracetoon and leaves its base64 string
 * here. builtins.ts loads this module only in a packaged build. Running from
 * source never loads it: Bun's runtime does not reliably run macros in
 * imported modules (1.3.14 sometimes leaves the call unreplaced, depending on
 * the importing program), so source runs read genres/ directly instead.
 */
import { genrePayload } from './genrePayload.ts' with { type: 'macro' };

export const GENRE_PAYLOAD: string = genrePayload();
