/**
 * The built-in genres: the packages in `genres/` at the repository root. A
 * source checkout reads genres/ directly. A packaged build (bundle or compiled
 * binary) reads the same plain files from the skill's assets folder
 * (assets/genres/, copied there by scripts/genre-assets.ts when it is built).
 * They are trusted data, so they are not re-validated at startup;
 * tests/genre-packages.test.ts holds each to the same validator as a user's.
 *
 * The packages are several MB of JSON, so they are read on first use, not at
 * startup: commands that never touch a genre (status, build-info, the
 * launcher's version check) don't pay for them.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { assetsDir } from '../../util/assets.ts';
import { parseGenreFile } from './manifest.ts';
import { GENRE_ASSETS, MANIFEST, PACKAGE_FILES, type Genre, type GenrePackage, type PackageFileName } from './types.ts';

// Injected at bundle and compile time (scripts/bundle.ts, scripts/build.ts); see src/version.ts.
declare const __TRACETOON_BUILD__: unknown;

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

/**
 * The built-in genres a packaged build ships in `assets` (the skill's assets
 * folder, or undefined when none was found). Throws when they are missing:
 * a build without its genres is broken, not a build with no genres.
 */
export function readPackagedGenreFiles(assets: string | undefined): BuiltInGenreFiles[] {
  const dir = assets ? join(assets, GENRE_ASSETS) : undefined;
  const found = dir && existsSync(dir) ? readGenreFiles(dir) : [];
  if (!found.length)
    throw new Error(
      `Tracetoon's built-in genres were not found${dir ? ` in ${dir}` : ''}: this build ships them in its skill's assets/${GENRE_ASSETS} folder. ` +
        'Reinstall Tracetoon, or set TRACETOON_ASSETS to the skill\'s assets folder.',
    );
  return found;
}

function loadBuiltInGenreFiles(): BuiltInGenreFiles[] {
  return typeof __TRACETOON_BUILD__ === 'undefined' ? readGenreFiles() : readPackagedGenreFiles(assetsDir(GENRE_ASSETS));
}

/**
 * An array filled by `load` the first time anything reads it. It is a real
 * array (Array.isArray, spread, every method) that is empty until then; the
 * proxy only fills it in before the first read or write goes through.
 */
export function lazyArray<T>(load: () => T[]): T[] {
  const target: T[] = [];
  let loaded = false;
  const fill = () => {
    if (loaded) return;
    const items = load();
    target.push(...items);
    loaded = true;
  };
  return new Proxy(target, {
    get: (t, key) => (fill(), Reflect.get(t, key)),
    set: (t, key, value) => (fill(), Reflect.set(t, key, value)),
    has: (t, key) => (fill(), Reflect.has(t, key)),
    ownKeys: (t) => (fill(), Reflect.ownKeys(t)),
    getOwnPropertyDescriptor: (t, key) => (fill(), Reflect.getOwnPropertyDescriptor(t, key)),
    defineProperty: (t, key, desc) => (fill(), Reflect.defineProperty(t, key, desc)),
    deleteProperty: (t, key) => (fill(), Reflect.deleteProperty(t, key)),
  });
}

export const BUILT_IN_GENRE_FILES: BuiltInGenreFiles[] = lazyArray(loadBuiltInGenreFiles);

export function builtInGenre({ dir, manifest, files }: BuiltInGenreFiles): Genre {
  const parsed = parseGenreFile(manifest);
  if (!parsed.genre) throw new Error(`Built-in genre ${dir} has a broken genre.md: ${parsed.problems.map((p) => `${p.where}: ${p.problem}`).join('; ')}`);
  const pkg = Object.fromEntries(Object.entries(files).map(([name, value]) => [PACKAGE_FILES[name as PackageFileName], value])) as GenrePackage;
  return { ...parsed.genre, ...(Object.keys(pkg).length ? { package: pkg } : {}) };
}

export const BUILT_IN_GENRES: Genre[] = lazyArray(() => BUILT_IN_GENRE_FILES.map(builtInGenre));
