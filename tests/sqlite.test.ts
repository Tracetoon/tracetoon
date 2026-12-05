import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Database, constants } from 'bun:sqlite';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReadOnly } from '../src/util/sqlite.ts';

let root: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'sqlite-ro-'));
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

/** A WAL-mode database with `rows` committed, in a folder whose name needs URL escaping. */
function walDb(name: string, rows: string[]): { path: string; db: Database } {
  const dir = join(root, `${name} dir #1`);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'store.db');
  const db = new Database(path);
  db.run('pragma journal_mode=WAL');
  db.run('create table t (v text)');
  for (const v of rows) db.run('insert into t values (?)', [v]);
  return { path, db };
}

const values = (path: string) => {
  const db = openReadOnly(path)!;
  try {
    return db.all<{ v: string }>('select v from t order by rowid').map((r) => r.v);
  } finally {
    db.close();
  }
};

test('reads a WAL database whose app has closed it (no -wal or -shm)', () => {
  const { path, db } = walDb('closed', ['a', 'b']);
  // Delete both files on close, as Goose's SQLite does (Apple's would keep them).
  db.fileControl(constants.SQLITE_FCNTL_PERSIST_WAL, 0);
  db.close();
  expect(existsSync(`${path}-wal`)).toBe(false);
  expect(existsSync(`${path}-shm`)).toBe(false);

  // (Where SQLite can open it normally, as on Windows or Node, it may
  // recreate the two files; the fallback only matters where it can't.)
  expect(values(path)).toEqual(['a', 'b']);
});

test('reads a closed database left with an empty -wal and no -shm', () => {
  // Apple's SQLite keeps an emptied -wal after a clean close.
  const { path, db } = walDb('empty-wal', ['a']);
  db.fileControl(constants.SQLITE_FCNTL_PERSIST_WAL, 0);
  db.close();
  writeFileSync(`${path}-wal`, '');
  expect(existsSync(`${path}-shm`)).toBe(false);
  expect(values(path)).toEqual(['a']);
});

test('reads commits that are still only in the -wal file while the app has it open', () => {
  const { path, db } = walDb('live', ['a']);
  try {
    db.run('pragma wal_autocheckpoint=0');
    db.run('insert into t values (?)', ['only-in-wal']);
    expect(existsSync(`${path}-wal`)).toBe(true);
    expect(values(path)).toEqual(['a', 'only-in-wal']);
  } finally {
    db.close();
  }
});

test('a missing database still fails to open', () => {
  expect(() => openReadOnly(join(root, 'missing.db'))).toThrow();
  expect(existsSync(join(root, 'missing.db'))).toBe(false);
});
