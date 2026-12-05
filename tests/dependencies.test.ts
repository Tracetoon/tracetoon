import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from './helpers.ts';
import { prepareDependencies } from '../scripts/dependencies.ts';

function g(cwd: string, ...args: string[]): string {
  const r = spawnSync(
    'git',
    [
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.com',
      '-c',
      'commit.gpgsign=false',
      ...args,
    ],
    { cwd, encoding: 'utf8' },
  );
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
}

/** An upstream "Showtail" with two commits, and a local copy cloned before the second. */
function fixture() {
  const upstream = tempDir('tracetoon-deps-upstream-');
  g(upstream, 'init', '-q', '-b', 'main');
  const pkg = join(upstream, 'packages', 'agent-traces');
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(pkg, 'index.ts'), 'export const v = 1;\n');
  g(upstream, 'add', '.');
  g(upstream, 'commit', '-qm', 'one');
  const stale = join(tempDir('tracetoon-deps-stale-'), 'Showtail');
  g(upstream, 'clone', '-q', upstream, stale);
  writeFileSync(join(pkg, 'index.ts'), 'export const v = 2;\n');
  g(upstream, 'commit', '-qam', 'two');
  const first = g(upstream, 'rev-parse', 'HEAD~1');
  const revision = g(upstream, 'rev-parse', 'HEAD');
  const pinAt = (rev: string) => ({
    revision: rev,
    packageTree: g(upstream, 'rev-parse', `${rev}:packages/agent-traces`),
  });
  const base = tempDir('tracetoon-deps-base-');
  const lock = (repository: string, pin = pinAt(revision)) =>
    writeFileSync(
      join(base, 'build-dependencies.json'),
      JSON.stringify({
        schema: 'tracetoon.build-dependencies/v1',
        showtail: { repository, ...pin },
      }),
    );
  return { upstream, stale, base, first, revision, lock, pinAt };
}

/** Run `fn` with stderr captured, so notes don't clutter the test output. */
function captureStderr<T>(fn: () => T): { value: T; stderr: string } {
  const original = process.stderr.write.bind(process.stderr);
  let stderr = '';
  process.stderr.write = ((chunk: string | Uint8Array) => {
    stderr += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk);
    return true;
  }) as typeof process.stderr.write;
  try {
    return { value: fn(), stderr };
  } finally {
    process.stderr.write = original;
  }
}

describe('pinned dependency checkout', () => {
  test('a local source that predates the pin is topped up from the locked repository', () => {
    const f = fixture();
    f.lock(f.upstream);
    const result = prepareDependencies(f.stale, f.base);
    expect(result.revision).toBe(f.revision);
    const target = join(f.base, '.tracetoon-deps', 'Showtail');
    expect(
      readFileSync(join(target, 'packages', 'agent-traces', 'index.ts'), 'utf8'),
    ).toContain('v = 2');
  });

  test('a failed clone leaves nothing behind, so the next run starts over', () => {
    const f = fixture();
    f.lock(join(f.upstream, 'missing'));
    expect(() => prepareDependencies(f.stale, f.base)).toThrow();
    expect(existsSync(join(f.base, '.tracetoon-deps', 'Showtail'))).toBe(false);
    f.lock(f.upstream);
    expect(prepareDependencies(f.stale, f.base).revision).toBe(f.revision);
  });

  test('a clean checkout at an older pin moves to the new pin and verifies', () => {
    const f = fixture();
    f.lock(f.upstream, f.pinAt(f.first));
    expect(prepareDependencies(f.stale, f.base).revision).toBe(f.first);
    const target = join(f.base, '.tracetoon-deps', 'Showtail');
    const index = join(target, 'packages', 'agent-traces', 'index.ts');
    expect(readFileSync(index, 'utf8')).toContain('v = 1');
    f.lock(f.upstream);
    const { value, stderr } = captureStderr(() => prepareDependencies(f.stale, f.base));
    expect(value.revision).toBe(f.revision);
    expect(g(target, 'rev-parse', 'HEAD')).toBe(f.revision);
    expect(readFileSync(index, 'utf8')).toContain('v = 2');
    expect(stderr).toContain(f.revision);
    // A second run has nothing to move.
    expect(captureStderr(() => prepareDependencies(f.stale, f.base)).stderr).toBe('');
  });

  test('a dirty checkout at an older pin is refused and left untouched', () => {
    const f = fixture();
    f.lock(f.upstream, f.pinAt(f.first));
    prepareDependencies(f.stale, f.base);
    const target = join(f.base, '.tracetoon-deps', 'Showtail');
    const index = join(target, 'packages', 'agent-traces', 'index.ts');
    writeFileSync(index, 'export const v = 99;\n');
    writeFileSync(join(target, 'notes.txt'), 'keep me\n');
    f.lock(f.upstream);
    expect(() => prepareDependencies(f.stale, f.base)).toThrow(
      'Preserve it for inspection',
    );
    expect(g(target, 'rev-parse', 'HEAD')).toBe(f.first);
    expect(readFileSync(index, 'utf8')).toBe('export const v = 99;\n');
    expect(readFileSync(join(target, 'notes.txt'), 'utf8')).toBe('keep me\n');
  });

  test('a moved pin whose package tree does not match is still refused', () => {
    const f = fixture();
    f.lock(f.upstream, f.pinAt(f.first));
    prepareDependencies(f.stale, f.base);
    // New revision, but the lock still names the old package tree.
    f.lock(f.upstream, {
      revision: f.revision,
      packageTree: f.pinAt(f.first).packageTree,
    });
    const target = join(f.base, '.tracetoon-deps', 'Showtail');
    expect(() => captureStderr(() => prepareDependencies(f.stale, f.base))).toThrow(
      'Preserve it for inspection',
    );
    expect(existsSync(join(target, '.git'))).toBe(true);
  });

  test('a dependency folder that is not its own Git checkout is refused, not moved', () => {
    const f = fixture();
    // The base is a repository; an empty dependency folder would otherwise
    // send Git commands up to it.
    f.lock(f.upstream);
    writeFileSync(join(f.base, '.gitignore'), '.tracetoon-deps/\n');
    g(f.base, 'init', '-q', '-b', 'main');
    g(f.base, 'add', '.');
    g(f.base, 'commit', '-qm', 'base');
    const head = g(f.base, 'rev-parse', 'HEAD');
    mkdirSync(join(f.base, '.tracetoon-deps', 'Showtail'), { recursive: true });
    expect(() => prepareDependencies(f.stale, f.base)).toThrow(
      'Preserve it for inspection',
    );
    expect(g(f.base, 'rev-parse', 'HEAD')).toBe(head);
    expect(g(f.base, 'symbolic-ref', 'HEAD')).toBe('refs/heads/main');
  });
});
