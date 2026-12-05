/**
 * Read-only SQLite for agents' session stores (Goose, OpenCode, Kilo, Devin,
 * Zed, Warp, Crush). The compiled binary runs on Bun (bun:sqlite); the shipped
 * bundle may run on Node 22+ (node:sqlite). Modules are loaded by computed name
 * so the bundler leaves them alone.
 */
import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface ReadOnlyDb {
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[];
  close(): void;
}

const load = createRequire(import.meta.url);

/** The size of the database's `-wal` file, 0 when there is none. */
const walSize = (path: string) => {
  try {
    return statSync(`${path}-wal`).size;
  } catch {
    return 0;
  }
};

/** Open `name` and read the schema once, so a refused open fails here, not at the caller's first query. */
function checked(open: (name: string) => ReadOnlyDb, name: string): ReadOnlyDb {
  const db = open(name);
  try {
    db.all('select 1 from sqlite_master limit 1');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** True when `path` starts with a SQLite header that says WAL mode (bytes 18 and 19 are both 2). */
function isWalFile(path: string): boolean {
  let fd: number | undefined;
  try {
    fd = openSync(path, 'r');
    const head = Buffer.alloc(100);
    const n = readSync(fd, head, 0, 100, 0);
    return (
      n === 100 &&
      head.subarray(0, 16).toString('latin1') === 'SQLite format 3\0' &&
      head[18] === 2 &&
      head[19] === 2
    );
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

const immutable = (path: string) => `${pathToFileURL(path).href}?immutable=1`;

/**
 * Open `path` read-only. Most stores use WAL mode, and an app that closes
 * cleanly deletes the `-wal` and `-shm` files (Apple's SQLite keeps an empty
 * `-wal` instead). A WAL database with no `-wal` data and no `-shm` is closed:
 * every commit is already in the main file and no connection is open (a live
 * one always has its `-shm`). Such a database is opened as immutable straight
 * away, which needs neither file and writes nothing. A
 * normal read-only open would either fail (Bun: "unable to open database
 * file", since it can't recreate them) or succeed and leave an empty `-wal`
 * and a `-shm` behind in the other app's folder (Node). If the app starts and
 * checkpoints during the few milliseconds of a read, that read may see a torn
 * page; the callers already treat a failed read as no data.
 *
 * Otherwise (a rollback-journal database, or a live WAL database whose `-wal`
 * holds commits that matter) the normal open is used, falling back to
 * immutable only when it fails and there is still no `-wal` data.
 */
function openWith(open: (name: string) => ReadOnlyDb, path: string): ReadOnlyDb {
  if (walSize(path) === 0 && !existsSync(`${path}-shm`) && isWalFile(path))
    try {
      return checked(open, immutable(path));
    } catch {
      /* a SQLite build that refuses the URI: the normal open below */
    }
  try {
    return checked(open, path);
  } catch (error) {
    if (!existsSync(path) || walSize(path) > 0) throw error;
    return checked(open, immutable(path));
  }
}

/** The database opened read-only, or undefined when this runtime has no SQLite. */
export function openReadOnly(path: string): ReadOnlyDb | undefined {
  if ((globalThis as { Bun?: unknown }).Bun) {
    const { Database, constants } = load(['bun', 'sqlite'].join(':')) as any;
    return openWith((name) => {
      // Bun's bundled SQLite (Linux, Windows) reads a `file:` name as a plain
      // path unless asked for URIs; macOS's system SQLite takes them either way.
      const db = name.startsWith('file:')
        ? new Database(name, constants.SQLITE_OPEN_READONLY | constants.SQLITE_OPEN_URI)
        : new Database(name, { readonly: true });
      return {
        all: (sql, ...params) => db.query(sql).all(...params),
        close: () => db.close(),
      };
    }, path);
  }
  let DatabaseSync: any;
  try {
    ({ DatabaseSync } = load(['node', 'sqlite'].join(':')) as any);
  } catch {
    return undefined;
  }
  return openWith((name) => {
    const db = new DatabaseSync(name, { readOnly: true });
    return {
      all: (sql, ...params) => db.prepare(sql).all(...params),
      close: () => db.close(),
    };
  }, path);
}

/** The last problem reading each store, by path; a successful read clears it. */
const problems = new Map<string, string>();

/**
 * Open the store at `path`, run `use`, and close it. A missing store gives
 * `fallback`. A store that can't be read also gives `fallback` (adapters treat
 * it as holding no sessions), but the reason is kept for `storeProblem`, so
 * `doctor` and `prepare` can say the store was unreadable instead of empty.
 */
export function withStore<T>(path: string, fallback: T, use: (db: ReadOnlyDb) => T): T {
  if (!existsSync(path)) {
    problems.delete(path);
    return fallback;
  }
  let db: ReadOnlyDb | undefined;
  try {
    db = openReadOnly(path);
    if (!db) {
      problems.set(
        path,
        `${basename(path)} could not be read: this runtime has no SQLite`,
      );
      return fallback;
    }
    const result = use(db);
    problems.delete(path);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    problems.set(path, `${basename(path)} could not be read: ${message}`);
    return fallback;
  } finally {
    try {
      db?.close();
    } catch {}
  }
}

/** Why the stores at `paths` could not be read last time, or undefined when they could. */
export function storeProblem(...paths: string[]): string | undefined {
  const found = [...new Set(paths)].flatMap((p) => problems.get(p) ?? []);
  return found.length ? found.join('; ') : undefined;
}
