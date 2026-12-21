import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import * as zlib from 'node:zlib';

export function logicalRollout(path: string): string {
  return path.endsWith('.jsonl.zst') ? path.slice(0, -4) : path;
}

/** Codex briefly keeps both representations while publishing or resuming a thread. */
export function rolloutFiles(root: string, depth = 3): string[] {
  const files = new Map<string, string>();
  function walk(dir: string, left: number) {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory() && left > 0) walk(path, left - 1);
      if (!entry.isFile() || !/^rollout-.*\.jsonl(?:\.zst)?$/.test(entry.name)) continue;
      const key = logicalRollout(path);
      if (key === path || !files.has(key)) files.set(key, path);
    }
  }
  walk(root, depth);
  return [...files.values()];
}

export function decodeRollout(bytes: Buffer): Buffer {
  if (typeof zlib.zstdDecompressSync !== 'function')
    throw new Error(
      'This runtime needs Zstandard support to read compressed Codex sessions.',
    );
  // Bound allocation even if a damaged frame advertises a much larger output.
  return zlib.zstdDecompressSync(bytes, { maxOutputLength: 512 * 1024 * 1024 });
}

function readRegular(path: string): Buffer | undefined {
  let fd;
  try {
    if (!lstatSync(path).isFile()) return undefined;
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    if (!fstatSync(fd).isFile()) return undefined;
    return readFileSync(fd);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT' && code !== 'ELOOP') throw err;
    return undefined;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Re-resolve the pair if the file changed format between discovery and use. */
export function readRollout(path: string): string {
  const plain = logicalRollout(path);
  const current = readRegular(plain);
  if (current) return current.toString('utf8');
  const packed = readRegular(plain + '.zst');
  if (packed) return decodeRollout(packed).toString('utf8');
  const resumed = readRegular(plain);
  if (resumed) return resumed.toString('utf8');
  throw new Error('Codex session file is unavailable.');
}

export function rolloutIdentity(path: string, text: string) {
  const stem = basename(logicalRollout(path), '.jsonl');
  const fallback =
    /-([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.exec(stem)?.[1] ?? stem;
  for (const line of text.slice(0, 131072).split(/\r?\n/)) {
    try {
      const item = JSON.parse(line);
      if (item?.type !== 'session_meta') continue;
      const meta = item.payload;
      return {
        sessionId: typeof meta?.id === 'string' ? meta.id : fallback,
        cwd: typeof meta?.cwd === 'string' ? meta.cwd : undefined,
      };
    } catch {
      // Skip malformed lines, as the session reader does.
    }
  }
  return { sessionId: fallback, cwd: undefined };
}
