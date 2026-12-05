import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Database, constants } from 'bun:sqlite';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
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

  expect(values(path)).toEqual(['a', 'b']);
  // Opened as immutable straight away: nothing is left in the app's folder.
  expect(existsSync(`${path}-wal`)).toBe(false);
  expect(existsSync(`${path}-shm`)).toBe(false);
});

test('reads a closed database left with an empty -wal and no -shm', () => {
  // Apple's SQLite keeps an emptied -wal after a clean close.
  const { path, db } = walDb('empty-wal', ['a']);
  db.fileControl(constants.SQLITE_FCNTL_PERSIST_WAL, 0);
  db.close();
  writeFileSync(`${path}-wal`, '');
  expect(existsSync(`${path}-shm`)).toBe(false);
  expect(values(path)).toEqual(['a']);
  expect(existsSync(`${path}-shm`)).toBe(false);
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

test('a rollback-journal database opens normally', () => {
  const dir = join(root, 'journal');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'store.db');
  const db = new Database(path);
  db.run('create table t (v text)');
  db.run('insert into t values (?)', ['a']);
  db.close();
  expect(values(path)).toEqual(['a']);
  expect(existsSync(`${path}-wal`)).toBe(false);
  expect(existsSync(`${path}-journal`)).toBe(false);
});

test('a file that is not SQLite still fails to open', () => {
  const path = join(root, 'junk.db');
  writeFileSync(path, Buffer.alloc(4096, 2));
  expect(() => openReadOnly(path)!.all('select 1 from t')).toThrow();
});

const node = spawnSync('node', ['-e', "require('node:sqlite')"], { encoding: 'utf8' });

// The shipped bundle runs on Node too, where a plain read-only open succeeds
// but leaves an empty -wal and a 32 KB -shm in the app's folder.
test.skipIf(node.status !== 0)(
  'on Node (node:sqlite), a closed WAL database leaves no -wal or -shm behind (skipped where node with node:sqlite is not on PATH)',
  async () => {
    const { path, db } = walDb('node', ['a', 'b']);
    db.fileControl(constants.SQLITE_FCNTL_PERSIST_WAL, 0);
    db.close();
    const out = join(root, 'node-bundle');
    const built = await Bun.build({
      entrypoints: [join(import.meta.dir, '..', 'src', 'util', 'sqlite.ts')],
      outdir: out,
      target: 'node',
      format: 'esm',
      naming: 'sqlite.mjs',
    });
    expect(built.success).toBe(true);
    const script = [
      `import { openReadOnly } from ${JSON.stringify(pathToFileURL(join(out, 'sqlite.mjs')).href)};`,
      `const db = openReadOnly(${JSON.stringify(path)});`,
      "console.log(JSON.stringify(db.all('select v from t order by rowid').map((r) => r.v)));",
      'db.close();',
    ].join('\n');
    const r = spawnSync('node', ['--input-type=module', '-e', script], {
      encoding: 'utf8',
    });
    expect(r.stderr).not.toContain('Error');
    expect(JSON.parse(r.stdout.trim())).toEqual(['a', 'b']);
    expect(existsSync(`${path}-wal`)).toBe(false);
    expect(existsSync(`${path}-shm`)).toBe(false);
  },
);

test('a missing database still fails to open', () => {
  expect(() => openReadOnly(join(root, 'missing.db'))).toThrow();
  expect(existsSync(join(root, 'missing.db'))).toBe(false);
});
