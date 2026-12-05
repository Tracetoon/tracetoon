/**
 * Genre folders: the one way to add comic genres. A genre is either a single
 * manifest file (`<id>.md`) or a package folder (`<id>/genre.md` plus JSON data
 * files: archetypes.json, casting.json, settings.json, staples.json,
 * memes.json, presentation.json, scenes.json, scene-premises.json). A package
 * holds no code: any other kind of file is refused. Built-in genres ship in
 * `genres/` at the repository root; the user's live in
 * `<config dir>/genres/` and a repo's in `.github/tracetoon/genres/`. A later
 * scope replaces an earlier genre with the same id: built-in, then user, then
 * repo.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { userConfigPath } from '../../config.ts';
import { GENRES } from '../genres.ts';
import { parseGenreFile as parseManifest, type GenreFileProblem, type ParsedGenreFile } from './manifest.ts';
import { MAX_FILE_BYTES, validatePackage } from './schema.ts';
import { MANIFEST, PACKAGE_FILES, type Genre, type GenrePackage, type PackageFileName } from './types.ts';

export type { GenreFileProblem, ParsedGenreFile } from './manifest.ts';

/**
 * A manifest's text as a genre: parsed, with the data of the built-in genre it
 * `extends` (a manifest-only genre has no data files of its own).
 */
export function parseGenreFile(text: string, opts: { path?: string; source?: Genre['source'] } = {}, builtins: Genre[] = GENRES): ParsedGenreFile {
  const parsed = parseManifest(text, opts);
  if (!parsed.genre) return parsed;
  const done = withPackage(parsed.genre, undefined, builtins);
  return { ...(done.genre ? { genre: done.genre } : {}), problems: [...parsed.problems, ...done.problems] };
}

/** `user`: `<config dir>/genres`, beside the user's config.json. */
export function userGenresDir(): string {
  return join(dirname(userConfigPath()), 'genres');
}

/** `repo`: `.github/tracetoon/genres` in the repository. */
export function repoGenresDir(root: string): string {
  return join(root, '.github', 'tracetoon', 'genres');
}

/**
 * A manifest's genre with its package: its own data files, over those of the
 * built-in genre it extends. `extends` reuses the built-in's audience and
 * style mix too unless the manifest names its own. A `ready` genre must have
 * an archetype guide and an enforced style.
 */
export function withPackage(genre: Genre, own: GenrePackage | undefined, builtins: Genre[] = GENRES): { genre?: Genre; problems: GenreFileProblem[] } {
  let pkg = own && Object.keys(own).length ? own : undefined;
  let audience = genre.audience;
  let styleMix = genre.styleMix;
  if (genre.extends) {
    const base = builtins.find((g) => g.id === genre.extends && g.package);
    if (!base) {
      const ids = builtins.filter((g) => g.package).map((g) => g.id);
      return { problems: [{ where: 'extends', problem: `"${genre.extends}" isn't a built-in genre with a package; use ${ids.join(', ') || 'none here'}` }] };
    }
    pkg = { ...base.package, ...(pkg ?? {}) };
    audience ??= base.audience;
    // The base's assigned style comes along, so extending a genre keeps its look enforced.
    styleMix ??= base.styleMix;
  }
  if (pkg?.casting && !pkg.archetypes) return { problems: [{ where: 'casting.json', problem: 'needs archetypes.json' }] };
  if (genre.status === 'ready') {
    if (!pkg?.archetypes) return { problems: [{ where: 'status', problem: 'ready needs a genre package with archetypes.json; use backlog until it has one' }] };
    if (!styleMix && !pkg.casting?.style_by_era)
      return { problems: [{ where: 'status', problem: 'ready needs an enforced style: a styleMix in genre.md or style_by_era in casting.json' }] };
  }
  return { genre: { ...genre, ...(audience ? { audience } : {}), ...(styleMix ? { styleMix } : {}), ...(pkg ? { package: pkg } : {}) }, problems: [] };
}

/** Reads one package folder: its manifest and data files, validated. */
function readPackageDir(dir: string, source: Genre['source'], builtins: Genre[]): ParsedGenreFile {
  const problems: GenreFileProblem[] = [];
  const manifestPath = join(dir, MANIFEST);
  if (!existsSync(manifestPath)) return { problems: [{ where: 'folder', problem: `has no ${MANIFEST}; a genre folder starts with its manifest` }] };
  const files: Partial<Record<PackageFileName, unknown>> = {};
  const sizes: Partial<Record<PackageFileName, number>> = {};
  let names: string[];
  try {
    names = readdirSync(dir).sort();
  } catch (e) {
    return { problems: [{ where: 'folder', problem: `can't be read: ${(e as Error).message}` }] };
  }
  for (const name of names) {
    if (name === MANIFEST || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (!(name in PACKAGE_FILES)) {
      const isData = /\.(md|json)$/i.test(name) && statSync(path).isFile();
      problems.push(
        isData
          ? { where: name, problem: `isn't a genre package file and is ignored; use ${Object.keys(PACKAGE_FILES).join(', ')}`, severity: 'warning' }
          : { where: name, problem: `a genre package holds only ${MANIFEST} and its JSON data files, never code or other files; remove it` },
      );
      continue;
    }
    const size = statSync(path).size;
    if (size > MAX_FILE_BYTES) {
      problems.push({ where: name, problem: `is ${size} bytes; keep each file under ${MAX_FILE_BYTES}` });
      continue;
    }
    try {
      files[name as PackageFileName] = JSON.parse(readFileSync(path, 'utf8'));
      sizes[name as PackageFileName] = size;
    } catch (e) {
      problems.push({ where: name, problem: `isn't valid JSON: ${(e as Error).message}` });
    }
  }
  const parsed = parseManifest(readFileSync(manifestPath, 'utf8'), { path: dir, ...(source ? { source } : {}) });
  problems.push(...parsed.problems.map((p) => ({ ...p, where: `${MANIFEST}: ${p.where}` })));
  const checked = validatePackage(files, sizes);
  problems.push(...checked.problems);
  if (!parsed.genre || problems.some((p) => p.severity !== 'warning')) return { problems };
  const done = withPackage(parsed.genre, checked.pkg, builtins);
  return { ...(done.genre ? { genre: done.genre } : {}), problems: [...problems, ...done.problems] };
}

/**
 * Reads a genre from a path: a manifest file, or a package folder. `path` is
 * recorded on the genre.
 */
export function readGenrePath(path: string, source?: Genre['source'], builtins: Genre[] = GENRES): ParsedGenreFile {
  let isDir: boolean;
  try {
    isDir = statSync(path).isDirectory();
  } catch (e) {
    return { problems: [{ where: 'file', problem: `can't be read: ${(e as Error).message}` }] };
  }
  if (isDir) return readPackageDir(path, source, builtins);
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (e) {
    return { problems: [{ where: 'file', problem: `can't be read: ${(e as Error).message}` }] };
  }
  return parseGenreFile(text, { path, ...(source ? { source } : {}) }, builtins);
}

export interface GenreFileResult extends ParsedGenreFile {
  path: string;
  source: 'user' | 'repo';
}

/** Every genre in one folder (manifest files and package folders), parsed, in name order. */
function readFolder(dir: string, source: 'user' | 'repo'): GenreFileResult[] {
  if (!existsSync(dir)) return [];
  let names: string[];
  try {
    names = readdirSync(dir).sort();
  } catch {
    return [];
  }
  return names.flatMap((n) => {
    if (n.startsWith('.')) return [];
    const path = join(dir, n);
    let isDir = false;
    try {
      isDir = statSync(path).isDirectory();
    } catch {
      return [];
    }
    if (!isDir && !n.toLowerCase().endsWith('.md')) return [];
    return [{ path, source, ...readGenrePath(path, source) }];
  });
}

export interface GenreCatalog {
  /** Built-in genres, then user and repo genres (a later scope replaces the same id). */
  genres: Genre[];
  /** Every user and repo genre read, with its problems. */
  files: GenreFileResult[];
}

/** The genres available here: built-in, the user's, and the repo's (when `root` is given). */
export function loadGenreCatalog(root?: string): GenreCatalog {
  const files = [...readFolder(userGenresDir(), 'user'), ...(root ? readFolder(repoGenresDir(root), 'repo') : [])];
  const byId = new Map<string, Genre>(GENRES.map((g) => [g.id, { ...g, source: 'built-in' as const }]));
  for (const f of files) if (f.genre) byId.set(f.genre.id, f.genre);
  return { genres: [...byId.values()], files };
}

/** Just the genres, for callers that don't report file problems. */
export const genreCatalog = (root?: string): Genre[] => loadGenreCatalog(root).genres;
