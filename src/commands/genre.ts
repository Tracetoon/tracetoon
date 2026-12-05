/** `tracetoon genre list` and `genre check`: the comic genres available here, and genre files and package folders. */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  loadGenreCatalog,
  readGenrePath,
  repoGenresDir,
  userGenresDir,
  type GenreFileProblem,
} from '../comic/genre/load.ts';
import { loadConfig } from '../config.ts';
import { genreById, inRotation, rotationGenres } from '../comic/genres.ts';
import type { Genre } from '../comic/genre/types.ts';
import { git } from '../util/exec.ts';
import { emit, UserError, type OutOpts } from './output.ts';

export function repoRoot(cwd: string): string | undefined {
  const top = git(cwd, ['rev-parse', '--show-toplevel']);
  return top.ok ? top.stdout.trim() : undefined;
}

/** A genre's standing: `ready` takes turns, `backlog` awaits conversion (pinnable), `custom` is a user's or repo's own. */
export const genreStatus = (g: Genre): 'ready' | 'backlog' | 'custom' => g.status ?? (inRotation(g) && g.source && g.source !== 'built-in' ? 'custom' : 'ready');

/** Ids in a config `genres` list that name no genre here. */
export function unknownGenres(ids: string[], catalog: Genre[]): string[] {
  return ids.filter((id) => !genreById(id, catalog));
}

const problemLine = (p: GenreFileProblem) =>
  `  ${p.severity === 'warning' ? 'warning: ' : ''}${p.where}: ${p.problem}`;

/** Every genre a comic can use here, with where each came from, and any broken genre files. */
export function genreListCmd(cwd: string, opts: OutOpts): void {
  const root = repoRoot(cwd);
  const { genres, files } = loadGenreCatalog(root);
  const config = loadConfig(root);
  const turns = new Set(rotationGenres(genres, config.genres).map((g) => g.id));
  const pinned = config.genre && config.genre !== 'auto' ? genreById(config.genre, genres)?.id ?? config.genre : undefined;
  const invalid = files.filter((f) => !f.genre);
  const folders = {
    user: userGenresDir(),
    ...(root ? { repo: repoGenresDir(root) } : {}),
  };
  emit(
    opts,
    {
      genres: genres.map((g) => ({
        id: g.id,
        name: g.name,
        source: g.source ?? 'built-in',
        status: genreStatus(g),
        rotation: pinned ? g.id === pinned : turns.has(g.id),
        ...(g.path ? { path: g.path } : {}),
      })),
      ...(pinned ? { pinned } : {}),
      invalid: invalid.map((f) => ({ path: f.path, source: f.source, problems: f.problems })),
      folders,
    },
    () =>
      [
        pinned
          ? `Every comic here uses the pinned genre "${pinned}" (config genre).`
          : `Comics take turns through the genres marked *${config.genres.length ? ' (config genres)' : ''}; backlog genres await conversion and are used only when pinned.`,
        ...genres.map(
          (g) =>
            `${(pinned ? g.id === pinned : turns.has(g.id)) ? '*' : ' '} ${g.id.padEnd(20)} ${genreStatus(g).padEnd(8)} ${g.name}${g.source && g.source !== 'built-in' ? `  (${g.source}: ${g.path})` : ''}`,
        ),
        ...invalid.flatMap((f) => [
          `Skipped ${f.path}:`,
          ...f.problems.map(problemLine),
        ]),
        `Add a genre: put a genre file or package folder in ${folders.user}${'repo' in folders ? ` or ${folders.repo}` : ''}; check it with tracetoon genre check <file-or-folder>.`,
      ].join('\n'),
  );
}

/** Validates one genre file or package folder; exit 1 when it has errors (warnings alone pass). */
export function genreCheckCmd(cwd: string, file: string, opts: OutOpts): void {
  const path = resolve(cwd, file);
  if (!existsSync(path)) throw new UserError(`No such file or folder: ${path}`);
  const { genre, problems } = readGenrePath(path);
  const ok = !!genre;
  const pkg = genre?.package;
  const data = pkg ? Object.keys(pkg) : [];
  emit(opts, { ok, path, ...(genre ? { id: genre.id, name: genre.name, data } : {}), problems }, () =>
    [
      ...problems.map(problemLine),
      ok ? `${path}: genre "${genre!.id}" looks good.` : `${path}: fix the problems above.`,
    ].join('\n'),
  );
  if (!ok) process.exitCode = 1;
}
