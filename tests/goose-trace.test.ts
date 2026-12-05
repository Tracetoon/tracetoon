import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { Database, constants } from 'bun:sqlite';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildDigest } from '../src/digest/build.ts';
import { prTruth } from '../src/git/pr.ts';
import { gooseAdapter } from '../src/integrations/goose/trace.ts';
import type { SessionMatch } from '../src/correlate/correlate.ts';
import type { TraceSession } from '../src/trace/types.ts';
import { makeRepo } from './helpers.ts';

// The digest test resolves real Git history; Windows process startup is slow.
setDefaultTimeout(30_000);

let root: string;

const content = JSON.stringify([
  { type: 'text', text: 'Running the tests.' },
  {
    type: 'toolRequest',
    id: 'call-1',
    toolCall: {
      status: 'success',
      value: { name: 'shell', arguments: { command: 'bun test' } },
    },
  },
]);

/** A Goose database with one session; `modern` adds the model columns. */
function makeDb(
  name: string,
  modelConfig: string | null,
  modern = true,
  metadata?: string,
) {
  const path = join(root, `${name}.db`);
  const db = new Database(path);
  db.run(
    `create table sessions (id text, name text, working_dir text, updated_at text${
      modern ? ', provider_name text, model_config_json text' : ''
    })`,
  );
  db.run(
    `create table messages (id integer primary key, session_id text, role text, created_timestamp integer, content_json text${
      modern ? ', metadata_json text' : ''
    })`,
  );
  if (modern) {
    db.run('insert into sessions values (?, ?, ?, ?, ?, ?)', [
      's1',
      'Fix tests',
      root,
      '2026-12-01 10:00:00',
      'chatgpt_codex',
      modelConfig,
    ]);
    db.run(
      'insert into messages (session_id, role, created_timestamp, content_json, metadata_json) values (?, ?, ?, ?, ?)',
      ['s1', 'assistant', 1_764_000_000, content, metadata ?? null],
    );
  } else {
    db.run('insert into sessions values (?, ?, ?, ?)', [
      's1',
      'Fix tests',
      root,
      '2026-12-01 10:00:00',
    ]);
    db.run(
      'insert into messages (session_id, role, created_timestamp, content_json) values (?, ?, ?, ?)',
      ['s1', 'assistant', 1_764_000_000, content],
    );
  }
  db.close();
  return path;
}

const read = (path: string): TraceSession =>
  gooseAdapter.read({
    agent: 'goose',
    sessionId: 's1',
    path: `${path}#s1`,
    mtimeMs: 0,
    cwd: root,
  });

const models = (s: TraceSession) => s.records.map((r) => r.model);

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'goose-trace-'));
  mkdirSync(root, { recursive: true });
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

test("the session's model_config_json names the model of its records", () => {
  const s = read(
    makeDb(
      'modern',
      JSON.stringify({
        model_name: 'gpt-5.6-sol',
        temperature: null,
        max_tokens: 128000,
      }),
    ),
  );
  expect(s.warnings).toEqual([]);
  expect(s.title).toBe('Fix tests');
  expect(s.records.map((r) => r.kind)).toEqual(['assistant', 'command']);
  expect(models(s)).toEqual(['gpt-5.6-sol', 'gpt-5.6-sol']);

  // The digest lists it, so the trailer is not `Goose:unknown-model`.
  const repo = makeRepo();
  repo.commit('feature.ts', 'export const n = 1;\n', 'Add feature');
  const match = {
    session: s,
    kept: s.records,
    droppedForeign: 0,
    score: 1,
    band: 'included',
    reasons: [],
    roots: [repo.root],
    addedByFile: new Map(),
    discardedEdits: 0,
    commitsMade: [],
    signals: {},
  } as unknown as SessionMatch;
  const digest = buildDigest(prTruth(repo.root, { base: 'main', noGh: true }), [match], {
    interop: { sources: [] } as any,
    full: true,
  });
  expect(digest.sessions[0]!.models).toEqual(['gpt-5.6-sol']);
});

test("a message's own model (metadata_json) wins over the session's", () => {
  const s = read(
    makeDb(
      'per-message',
      JSON.stringify({ model_name: 'gpt-5.6-sol' }),
      true,
      JSON.stringify({
        inference: { provider: 'chatgpt_codex', requestedModel: 'gpt-5.6-luna' },
      }),
    ),
  );
  expect(models(s)).toEqual(['gpt-5.6-luna', 'gpt-5.6-luna']);
});

test('malformed or missing model JSON leaves records without a model', () => {
  for (const [name, config, metadata] of [
    ['bad-json', '{"model_name": ', 'not json'],
    ['null-config', null, undefined],
  ] as const) {
    const s = read(makeDb(name, config, true, metadata));
    expect(s.warnings).toEqual([]);
    expect(s.records.length).toBe(2);
    expect(models(s)).toEqual([undefined, undefined]);
  }
});

test('an old database without the model columns still reads', () => {
  const s = read(makeDb('old', null, false));
  expect(s.warnings).toEqual([]);
  expect(s.title).toBe('Fix tests');
  expect(s.records.length).toBe(2);
  expect(models(s)).toEqual([undefined, undefined]);
});

test('a closed Goose database in WAL mode is still found and read', () => {
  // Goose keeps WAL mode and deletes the -wal and -shm files when it quits;
  // a read-only open used to fail then, so its sessions silently vanished.
  const data = join(root, 'closed-wal');
  mkdirSync(join(data, 'sessions'), { recursive: true });
  const path = join(data, 'sessions', 'sessions.db');
  renameSync(
    makeDb('closed-wal-src', JSON.stringify({ model_name: 'gpt-5.6-sol' })),
    path,
  );
  const wal = new Database(path);
  wal.run('pragma journal_mode=WAL');
  wal.fileControl(constants.SQLITE_FCNTL_PERSIST_WAL, 0);
  wal.close();
  expect(existsSync(`${path}-wal`)).toBe(false);

  const before = process.env.GOOSE_DATA_DIR;
  process.env.GOOSE_DATA_DIR = data;
  try {
    const n = gooseAdapter.count();
    // The store's own error, so a failure here says why it couldn't be read.
    expect(gooseAdapter.problem?.()).toBeUndefined();
    expect(n).toBe(1);
    const refs = gooseAdapter.discover({ roots: [root], sinceMs: 0, all: true } as any);
    expect(refs.map((r) => r.sessionId)).toEqual(['s1']);
    const s = gooseAdapter.read(refs[0]!);
    expect(s.warnings).toEqual([]);
    expect(models(s)).toEqual(['gpt-5.6-sol', 'gpt-5.6-sol']);
    expect(gooseAdapter.problem?.()).toBeUndefined();
  } finally {
    if (before === undefined) delete process.env.GOOSE_DATA_DIR;
    else process.env.GOOSE_DATA_DIR = before;
  }
});

test('an unreadable Goose database reads as empty, and says why', () => {
  const data = join(root, 'corrupt');
  mkdirSync(join(data, 'sessions'), { recursive: true });
  writeFileSync(join(data, 'sessions', 'sessions.db'), randomBytes(8192));
  const before = process.env.GOOSE_DATA_DIR;
  process.env.GOOSE_DATA_DIR = data;
  try {
    expect(gooseAdapter.home()).toBe(data);
    expect(gooseAdapter.count()).toBe(0);
    expect(
      gooseAdapter.discover({ roots: [root], sinceMs: 0, all: true } as any),
    ).toEqual([]);
    // Not "0 sessions": doctor and prepare report the store as unreadable.
    expect(gooseAdapter.problem?.()).toMatch(/^sessions\.db could not be read: \S/);
  } finally {
    if (before === undefined) delete process.env.GOOSE_DATA_DIR;
    else process.env.GOOSE_DATA_DIR = before;
  }
});
