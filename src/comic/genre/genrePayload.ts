/**
 * The built-in genre packages (genres/ at the repository root): read from disk
 * when running from source, and compressed into packaged builds.
 *
 * `genrePayload` is a Bun macro that genreEmbedded.ts imports
 * (`with { type: 'macro' }`): Bun.build (scripts/bundle.ts) and
 * `bun build --compile` (scripts/build.ts) run it and inline the base64 string
 * it returns. The packages are about 10 MB of JSON; shipped as JSON modules
 * they made the bundle larger than the 5 MiB a plugin file may be. Compressed
 * they are about 2.7 MB of base64. The output is deterministic: packages and
 * files in sorted, fixed order, compact JSON, fixed brotli parameters.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';
import { MANIFEST, PACKAGE_FILES, type PackageFileName } from './types.ts';

/** genres/ in this checkout. A function: a packaged build never reads it. */
export const genresDir = () => resolve(import.meta.dir, '../../../genres');

export interface BuiltInGenreFiles {
  /** The folder under genres/. */
  dir: string;
  /** genre.md's text. */
  manifest: string;
  /** The parsed data files, by file name. */
  files: Partial<Record<PackageFileName, unknown>>;
}

/** Every package folder in `dir` (one with a genre.md), read in sorted order. */
export function readGenreFiles(dir = genresDir()): BuiltInGenreFiles[] {
  return readdirSync(dir)
    .filter((n) => !n.startsWith('.') && statSync(join(dir, n)).isDirectory() && existsSync(join(dir, n, MANIFEST)))
    .sort()
    .map((name) => ({
      dir: name,
      manifest: readFileSync(join(dir, name, MANIFEST), 'utf8').replace(/\r\n/g, '\n'),
      files: Object.fromEntries(
        (Object.keys(PACKAGE_FILES) as PackageFileName[])
          .filter((f) => existsSync(join(dir, name, f)))
          .map((f) => [f, JSON.parse(readFileSync(join(dir, name, f), 'utf8'))]),
      ),
    }));
}

const BROTLI_PARAMS = {
  [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
  [constants.BROTLI_PARAM_QUALITY]: 11,
  [constants.BROTLI_PARAM_LGWIN]: 24,
};

/** base64 of brotli(JSON of readGenreFiles(dir)). Quality 11 takes about 15 s. */
export function compressGenres(dir = genresDir()): string {
  const json = Buffer.from(JSON.stringify(readGenreFiles(dir)), 'utf8');
  return brotliCompressSync(json, { params: { ...BROTLI_PARAMS, [constants.BROTLI_PARAM_SIZE_HINT]: json.length } }).toString('base64');
}

/** Hash of every file compressGenres reads, plus everything else its output depends on. */
function inputKey(dir: string): string {
  const hash = createHash('sha256').update(JSON.stringify({ format: 1, bun: process.versions.bun ?? null, brotli: BROTLI_PARAMS }));
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith('.') || !statSync(join(dir, name)).isDirectory()) continue;
    for (const file of [MANIFEST, ...Object.keys(PACKAGE_FILES)].sort())
      if (existsSync(join(dir, name, file))) hash.update(`${name}/${file}\0`).update(readFileSync(join(dir, name, file))).update('\0');
  }
  return hash.digest('hex');
}

/**
 * The macro. Quality 11 takes about 15 s, and CI builds several times per job
 * (bundle, compile, one per release target), so the result is cached under
 * node_modules/.cache, keyed by a hash of its inputs; the output is the same
 * bytes either way. TRACETOON_GENRE_CACHE=0 skips the cache
 * (scripts/reproduce.ts sets it, so both of its builds compress afresh).
 */
export function genrePayload(): string {
  if (process.env.TRACETOON_GENRE_CACHE === '0') return compressGenres();
  const cacheDir = resolve(import.meta.dir, '../../../node_modules/.cache/tracetoon-genre-payload');
  const file = join(cacheDir, `${inputKey(genresDir())}.b64`);
  try {
    return readFileSync(file, 'utf8');
  } catch {}
  const payload = compressGenres();
  try {
    mkdirSync(cacheDir, { recursive: true });
    for (const old of readdirSync(cacheDir)) rmSync(join(cacheDir, old), { force: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, payload);
    renameSync(tmp, file);
  } catch {}
  return payload;
}
