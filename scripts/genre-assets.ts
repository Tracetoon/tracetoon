/**
 * Copy the built-in genre packages (genres/ at the repository root, the source
 * of truth) into the skill's assets folder, where a packaged build reads them
 * (src/comic/genre/builtins.ts). The files are copied byte for byte, each as
 * plain JSON or Markdown, so anyone inspecting the package can read them; only
 * package folders (those with a genre.md) and the documented package files go.
 * The copy is a build output: gitignored, and left out of the build identity
 * (scripts/build-info.ts hashes genres/ itself).
 *
 *   bun scripts/genre-assets.ts    (scripts/bundle.ts and scripts/build.ts run it)
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { GENRE_ASSETS, MANIFEST, PACKAGE_FILES } from '../src/comic/genre/types.ts';

const root = resolve(import.meta.dir, '..');
/** The copy's path from the repository root. */
export const GENRE_ASSETS_PATH = `plugin/skills/tracetoon/assets/${GENRE_ASSETS}`;

export function copyGenreAssets(): { packages: number; files: number; bytes: number } {
  const from = join(root, 'genres');
  const to = join(root, GENRE_ASSETS_PATH);
  rmSync(to, { recursive: true, force: true });
  let files = 0;
  let bytes = 0;
  const packages = readdirSync(from)
    .filter((n) => !n.startsWith('.') && statSync(join(from, n)).isDirectory() && existsSync(join(from, n, MANIFEST)))
    .sort();
  for (const name of packages) {
    mkdirSync(join(to, name), { recursive: true });
    for (const file of [MANIFEST, ...Object.keys(PACKAGE_FILES)].sort()) {
      if (!existsSync(join(from, name, file))) continue;
      copyFileSync(join(from, name, file), join(to, name, file));
      files++;
      bytes += statSync(join(to, name, file)).size;
    }
  }
  if (!packages.length) throw new Error('genres/ holds no genre packages to ship.');
  return { packages: packages.length, files, bytes };
}

if (import.meta.main) {
  const r = copyGenreAssets();
  console.log(`genres: ${r.packages} packages, ${r.files} files (${(r.bytes / 1024).toFixed(0)} KB) in ${GENRE_ASSETS_PATH}`);
}
