/**
 * Where a release starts: the previous release's tag, and the commits on the
 * base branch since then.
 *
 * Tags often aren't on the base branch. A repo that squash-merges its release
 * PR tags the prep branch's last commit (Tracetoon tags the promotion commit),
 * so the tag isn't an ancestor of main. The range then starts where the tag's
 * branch left the base, and the previous release's own prep commit is left
 * out.
 */
import { git } from '../util/exec.ts';
import { compareVersions, parseVersion } from '../update/version.ts';

export interface ReleaseRange {
  /** What the range starts after: the tag or ref given or chosen. */
  since: string;
  /** How `since` was chosen and how the range was cut. */
  method: 'given' | 'tag' | 'tag-off-branch';
  /** Exclusive start (a commit sha). */
  from: string;
  /** Inclusive end (a commit sha). */
  to: string;
  /** Commits in `from..to` left out: the previous release's prep commit. */
  excluded: { sha: string; subject: string }[];
}

/** Release tags (v1.2.3, 1.2.3-rc.4), newest version first; tags with a `/` are other things. */
export function versionTags(cwd: string): { tag: string; sha: string }[] {
  const r = git(cwd, ['tag', '--list', '--format=%(refname:short)%09%(*objectname)%09%(objectname)']);
  if (!r.ok) return [];
  return r.stdout
    .split(/\r?\n/)
    .flatMap((line) => {
      const [tag, peeled, sha] = line.split('\t');
      if (!tag || tag.includes('/') || !parseVersion(tag)) return [];
      return [{ tag, sha: peeled || sha! }];
    })
    .sort((a, b) => compareVersions(b.tag, a.tag));
}

const sha = (cwd: string, ref: string): string | undefined => {
  const r = git(cwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  return r.ok ? r.stdout.trim() : undefined;
};

const isAncestor = (cwd: string, a: string, b: string) =>
  git(cwd, ['merge-base', '--is-ancestor', a, b]).ok;

/** A commit that prepared release `version` ("Prepare 1.0.0-rc.57 (#259)", "Release v2.1.0"). */
function prepares(subject: string, version: string): boolean {
  const v = version.replace(/^v/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(String.raw`^(?:prepare|release|bump(?: version)?(?: to)?)\b.*\bv?${v}\b`, 'i').test(subject);
}

export class NoReleaseBoundary extends Error {}

/**
 * The commits a release carries: from the previous release (`since`, else
 * the newest version tag that isn't `to` itself) up to `to`.
 */
export function releaseRange(
  cwd: string,
  to: string,
  opts: { since?: string } = {},
): ReleaseRange {
  const end = sha(cwd, to);
  if (!end) throw new NoReleaseBoundary(`Cannot resolve ${to} to a commit.`);
  let since = opts.since;
  let start: string | undefined;
  if (since) {
    start = sha(cwd, since);
    if (!start) throw new NoReleaseBoundary(`Cannot resolve --since ${since} to a commit.`);
  } else {
    const tag = versionTags(cwd).find((t) => t.sha !== end);
    if (!tag)
      throw new NoReleaseBoundary(
        'No version tag found to start the release from; pass --since <tag or commit>.',
      );
    since = tag.tag;
    start = tag.sha;
  }
  if (isAncestor(cwd, start, end))
    return { since, method: opts.since ? 'given' : 'tag', from: start, to: end, excluded: [] };
  const mb = git(cwd, ['merge-base', start, end]);
  if (!mb.ok || !mb.stdout.trim())
    throw new NoReleaseBoundary(`${since} shares no history with ${to}; pass --since <commit>.`);
  const from = mb.stdout.trim();
  // The previous release's PR came back to the base as its own commit (a squash).
  const version = parseVersion(since) ? since : undefined;
  const excluded = version
    ? firstParentCommits(cwd, from, end).filter((c) => prepares(c.subject, version))
    : [];
  return {
    since,
    method: opts.since ? 'given' : 'tag-off-branch',
    from,
    to: end,
    excluded: excluded.map(({ sha, subject }) => ({ sha, subject })),
  };
}

export interface RangeCommit {
  sha: string;
  subject: string;
  body: string;
  /** Committer time, seconds. */
  time: number;
}

/**
 * The base branch's own commits in `from..to`, oldest first: one per squash
 * or merge, the way the branch received each PR (merged PRs' inner commits are
 * not listed).
 */
export function firstParentCommits(cwd: string, from: string, to: string): RangeCommit[] {
  const r = git(cwd, [
    'log',
    '--first-parent',
    '--reverse',
    '--format=%H%x1f%s%x1f%ct%x1f%b%x1e',
    `${from}..${to}`,
  ]);
  if (!r.ok) return [];
  return r.stdout
    .split('\x1e')
    .map((s) => s.replace(/^\s+/, ''))
    .filter(Boolean)
    .map((s) => {
      const [sha, subject, time, body] = s.split('\x1f');
      return { sha: sha!, subject: subject ?? '', time: Number(time) || 0, body: (body ?? '').trim() };
    });
}
