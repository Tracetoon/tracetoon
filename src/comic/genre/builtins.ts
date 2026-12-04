/**
 * The built-in genres: the packages in `genres/` at the repository root,
 * bundled into Tracetoon through static imports (builtin.generated.ts). They
 * are trusted data, so they are not re-validated at startup;
 * tests/genre-packages.test.ts holds each to the same validator as a user's.
 */
import { BUILT_IN_GENRE_FILES } from './builtin.generated.ts';
import { parseGenreFile } from './manifest.ts';
import { PACKAGE_FILES, type Genre, type GenrePackage, type PackageFileName } from './types.ts';

export interface BuiltInGenreFiles {
  /** The folder under genres/. */
  dir: string;
  /** genre.md's text. */
  manifest: string;
  /** The parsed data files, by file name. */
  files: Partial<Record<PackageFileName, unknown>>;
}

export function builtInGenre({ dir, manifest, files }: BuiltInGenreFiles): Genre {
  const parsed = parseGenreFile(manifest);
  if (!parsed.genre) throw new Error(`Built-in genre ${dir} has a broken genre.md: ${parsed.problems.map((p) => `${p.where}: ${p.problem}`).join('; ')}`);
  const pkg = Object.fromEntries(Object.entries(files).map(([name, value]) => [PACKAGE_FILES[name as PackageFileName], value])) as GenrePackage;
  return { ...parsed.genre, ...(Object.keys(pkg).length ? { package: pkg } : {}) };
}

export const BUILT_IN_GENRES: Genre[] = BUILT_IN_GENRE_FILES.map(builtInGenre);
