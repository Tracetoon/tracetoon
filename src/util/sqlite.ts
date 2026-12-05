/**
 * Read-only SQLite for agents' session stores (Goose, OpenCode, Kilo, Devin,
 * Zed, Warp, Crush). The compiled binary runs on Bun (bun:sqlite); the shipped
 * bundle may run on Node 22+ (node:sqlite). Modules are loaded by computed name
 * so the bundler leaves them alone.
 */
import { existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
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

/**
 * Open `path` read-only. Most stores use WAL mode, and an app that closes
 * cleanly deletes the `-wal` and `-shm` files. A read-only connection can't
 * recreate them, so SQLite refuses to read the database ("unable to open
 * database file"), on Bun at least, whenever the app isn't running. With no
 * `-wal` file, or an empty one (Apple's SQLite keeps it at 0 bytes), every
 * commit is already in the main file, so the database is opened as immutable
 * instead, which needs neither file and writes nothing. If the app starts and
 * checkpoints during the few milliseconds of a read, that read may see a torn
 * page; the callers already treat a failed read as no data. When the `-wal`
 * file holds data, its commits matter, so only the normal open is used.
 */
function openWith(open: (name: string) => ReadOnlyDb, path: string): ReadOnlyDb {
  try {
    return checked(open, path);
  } catch (error) {
    if (!existsSync(path) || walSize(path) > 0) throw error;
    return checked(open, `${pathToFileURL(path).href}?immutable=1`);
  }
}

/** The database opened read-only, or undefined when this runtime has no SQLite. */
export function openReadOnly(path: string): ReadOnlyDb | undefined {
  if ((globalThis as { Bun?: unknown }).Bun) {
    const { Database } = load(['bun', 'sqlite'].join(':')) as any;
    return openWith((name) => {
      const db = new Database(name, { readonly: true });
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
