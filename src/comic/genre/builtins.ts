/**
 * The built-in genres: the packages in `genres/` at the repository root. A
 * packaged build (bundle or compiled binary) carries them as one
 * brotli-compressed payload (genreEmbedded.ts); a source checkout reads
 * genres/ directly. They are trusted data, so they are not re-validated at
 * startup; tests/genre-packages.test.ts holds each to the same validator as a
 * user's.
 */
import { brotliDecompressSync } from 'node:zlib';
import { readGenreFiles, type BuiltInGenreFiles } from './genrePayload.ts';
import { parseGenreFile } from './manifest.ts';
import { PACKAGE_FILES, type Genre, type GenrePackage, type PackageFileName } from './types.ts';

export type { BuiltInGenreFiles };

// Injected at bundle and compile time (scripts/bundle.ts, scripts/build.ts); see src/version.ts.
declare const __TRACETOON_BUILD__: unknown;

/** The genre packages from a genrePayload string (base64 of brotli-compressed JSON). */
export function decodeGenrePayload(payload: string): BuiltInGenreFiles[] {
  return JSON.parse(brotliDecompressSync(Buffer.from(payload, 'base64')).toString('utf8'));
}

function loadBuiltInGenreFiles(): BuiltInGenreFiles[] {
  if (typeof __TRACETOON_BUILD__ === 'undefined') return readGenreFiles();
  // A require, not an import, so a source run never loads the macro module.
  const { GENRE_PAYLOAD } = require('./genreEmbedded.ts') as typeof import('./genreEmbedded.ts');
  return decodeGenrePayload(GENRE_PAYLOAD);
}

export const BUILT_IN_GENRE_FILES: BuiltInGenreFiles[] = loadBuiltInGenreFiles();

export function builtInGenre({ dir, manifest, files }: BuiltInGenreFiles): Genre {
  const parsed = parseGenreFile(manifest);
  if (!parsed.genre) throw new Error(`Built-in genre ${dir} has a broken genre.md: ${parsed.problems.map((p) => `${p.where}: ${p.problem}`).join('; ')}`);
  const pkg = Object.fromEntries(Object.entries(files).map(([name, value]) => [PACKAGE_FILES[name as PackageFileName], value])) as GenrePackage;
  return { ...parsed.genre, ...(Object.keys(pkg).length ? { package: pkg } : {}) };
}

export const BUILT_IN_GENRES: Genre[] = BUILT_IN_GENRE_FILES.map(builtInGenre);
