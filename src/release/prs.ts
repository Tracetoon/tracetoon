/**
 * The pull requests a release carries: every PR merged into the base branch
 * in the release's range. Squash subjects ("… (#12)") and merge subjects
 * ("Merge pull request #12 …") name them locally; GitHub fills in each PR's
 * title, labels, author and description, and finds the PRs whose subject
 * doesn't say. Offline, the local names are all there is.
 *
 * PR descriptions are other people's text: they are kept as data (trimmed,
 * comments and images removed, mentions defused) and never read as
 * instructions.
 */
import { gh, git } from '../util/exec.ts';
import { defuseMentions, humanPart, regionContent } from '../github/body.ts';
import { repoArgs } from '../github/target.ts';
import { firstParentCommits, type RangeCommit, type ReleaseRange } from './boundary.ts';

export interface ReleasedPr {
  number: number;
  title: string;
  author?: string;
  labels: string[];
  url?: string;
  /** The base branch's commit that brought it in. */
  commit: string;
  additions?: number;
  deletions?: number;
  /** The description's first paragraph, as data (≤ SUMMARY_CHARS). */
  summary: string;
  /** Where the details came from: GitHub, or only the commit subject. */
  source: 'gh' | 'git';
  /** A later commit in the release reverts this PR's commit. */
  reverted?: true;
  /** Where most of its changed lines are (`src/comic`, `docs`), for grouping without labels. */
  area?: string;
}

export interface ReleasePrs {
  prs: ReleasedPr[];
  /** Base-branch commits in the range that no PR brought in. */
  direct: { sha: string; subject: string }[];
  warnings: string[];
}

export const SUMMARY_CHARS = 300;
/** At most this many per-commit lookups for commits whose subject names no PR. */
const LOOKUP_CAP = 50;

/** The PR number a squash or merge subject names, if any. */
export function subjectPr(subject: string): number | undefined {
  const m =
    /\(#(\d+)\)\s*$/.exec(subject) ?? /^Merge pull request #(\d+)\b/.exec(subject);
  return m ? Number(m[1]) : undefined;
}

/** A squash subject without its "(#12)", or a merge commit's PR title from its body. */
function subjectTitle(c: RangeCommit): string {
  if (/^Merge pull request #\d+/.test(c.subject))
    return c.body.split(/\r?\n/).find((l) => l.trim())?.trim() ?? c.subject;
  return c.subject.replace(/\s*\(#\d+\)\s*$/, '');
}

/** The first paragraph of a PR description, as plain data. */
export function prSummary(body: string | undefined): string {
  if (!body) return '';
  const own = regionContent(body) ?? humanPart(body);
  const text = own
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<details>[\s\S]*?<\/details>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/ ?\[[A-Z]{1,3}\d+(?:[,;\s]+[A-Z]{1,3}\d+)*\]/g, '');
  const para =
    text
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .find((p) => p && !/^#{1,6}\s/.test(p)) ?? '';
  const clipped =
    para.length > SUMMARY_CHARS ? `${para.slice(0, SUMMARY_CHARS - 1).trimEnd()}…` : para;
  return defuseMentions(clipped);
}

interface GhPr {
  number: number;
  title?: string;
  body?: string;
  url?: string;
  author?: { login?: string };
  labels?: { name?: string }[];
  mergeCommit?: { oid?: string } | null;
  additions?: number;
  deletions?: number;
}

const FIELDS = 'number,title,body,url,author,labels,mergeCommit,additions,deletions';

function parseList(stdout: string): GhPr[] {
  try {
    const rows = JSON.parse(stdout);
    return Array.isArray(rows) ? (rows as GhPr[]).filter((r) => Number.isInteger(r?.number)) : [];
  } catch {
    return [];
  }
}

/** `gh api repos/{repo}/commits/{sha}/pulls` rows (REST names), in the `gh pr list` shape. */
function restPulls(stdout: string): GhPr[] {
  try {
    const rows = JSON.parse(stdout);
    if (!Array.isArray(rows)) return [];
    return rows
      .filter((r) => Number.isInteger(r?.number))
      .map((r) => ({
        number: r.number,
        title: r.title,
        body: r.body ?? undefined,
        url: r.html_url,
        author: r.user?.login ? { login: r.user.login } : undefined,
        labels: Array.isArray(r.labels) ? r.labels : [],
        mergeCommit: r.merge_commit_sha ? { oid: r.merge_commit_sha } : null,
      }));
  } catch {
    return [];
  }
}

const fromGh = (p: GhPr, commit: string): ReleasedPr => ({
  number: p.number,
  title: (p.title ?? '').trim() || `#${p.number}`,
  ...(p.author?.login ? { author: p.author.login } : {}),
  labels: (p.labels ?? []).flatMap((l) => (l?.name ? [l.name] : [])),
  ...(p.url ? { url: p.url } : {}),
  commit,
  ...(typeof p.additions === 'number' ? { additions: p.additions } : {}),
  ...(typeof p.deletions === 'number' ? { deletions: p.deletions } : {}),
  summary: prSummary(p.body),
  source: 'gh',
});

/** The PRs merged into the base branch in `range` (oldest merge first). */
export function releasedPrs(
  cwd: string,
  range: ReleaseRange,
  opts: { offline?: boolean; repo?: string } = {},
): ReleasePrs {
  const skip = new Set(range.excluded.map((c) => c.sha));
  const commits = firstParentCommits(cwd, range.from, range.to).filter((c) => !skip.has(c.sha));
  const warnings: string[] = [];
  const byCommit = new Map<string, GhPr>();
  const byNumber = new Map<number, GhPr>();
  if (!opts.offline && commits.length) {
    // One listing of PRs merged since the range began; matched by merge commit or number.
    const since = new Date((commits[0]!.time - 86_400) * 1000).toISOString().slice(0, 10);
    const r = gh(cwd, [
      'pr',
      'list',
      '--state',
      'merged',
      '--limit',
      '1000',
      '--search',
      `merged:>=${since}`,
      ...repoArgs(opts.repo),
      '--json',
      FIELDS,
    ]);
    if (r.ok)
      for (const p of parseList(r.stdout)) {
        byNumber.set(p.number, p);
        if (p.mergeCommit?.oid) byCommit.set(p.mergeCommit.oid, p);
      }
    else warnings.push('GitHub could not list the merged PRs; details come from commit subjects only.');
  }
  const prs: ReleasedPr[] = [];
  const direct: ReleasePrs['direct'] = [];
  const seen = new Set<number>();
  let lookups = 0;
  for (const c of commits) {
    const named = subjectPr(c.subject);
    let p = byCommit.get(c.sha) ?? (named !== undefined ? byNumber.get(named) : undefined);
    if (!p && named === undefined && !opts.offline && opts.repo && lookups < LOOKUP_CAP) {
      lookups++;
      const r = gh(cwd, ['api', `repos/${opts.repo}/commits/${c.sha}/pulls`]);
      p = r.ok ? restPulls(r.stdout).find((x) => x.mergeCommit?.oid === c.sha) : undefined;
    }
    if (p) {
      if (seen.has(p.number)) continue;
      seen.add(p.number);
      prs.push(fromGh(p, c.sha));
    } else if (named !== undefined) {
      if (seen.has(named)) continue;
      seen.add(named);
      prs.push({
        number: named,
        title: subjectTitle(c),
        labels: [],
        commit: c.sha,
        summary: '',
        source: 'git',
      });
    } else direct.push({ sha: c.sha, subject: c.subject });
  }
  if (lookups >= LOOKUP_CAP)
    warnings.push(`Stopped looking up commits one by one after ${LOOKUP_CAP}; the rest are listed as direct commits.`);
  // A PR whose commit a later commit in the range reverts ("This reverts commit <sha>.").
  const reverted = new Set(
    commits.flatMap((c) => [...c.body.matchAll(/This reverts commit ([0-9a-f]{7,40})/g)].map((m) => m[1]!)),
  );
  for (const p of prs)
    if ([...reverted].some((r) => p.commit.startsWith(r) || r.startsWith(p.commit))) p.reverted = true;
  for (const p of prs) {
    const area = prArea(cwd, p.commit);
    if (area) p.area = area;
  }
  return { prs, direct, warnings };
}

/** Generated, vendored and lock files say nothing about what a PR is about; tests follow their code. */
const NOT_AREA =
  /^(?:plugins|dist|build|vendor|node_modules|tests?|__tests__|spec)\/|(?:^|\/)(?:llms[^/]*\.txt|[^/]*\.lock|package-lock\.json|bun\.lockb?|[^/]*\.generated\.[^/]+)$|^docs\/agents\//;

/** A path's area: two levels under src/, lib/, packages/ or apps/, else its top folder. */
export function areaOf(path: string): string | undefined {
  if (NOT_AREA.test(path)) return undefined;
  const parts = path.split('/');
  if (parts.length < 2) return undefined;
  if (/^(?:src|lib|packages|apps)$/.test(parts[0]!) && parts.length > 2) return `${parts[0]}/${parts[1]}`;
  return parts[0];
}

/** The area with the most changed lines in the commit that brought a PR in (local git only). */
function prArea(cwd: string, sha: string): string | undefined {
  const r = git(cwd, ['diff', '--numstat', '--no-renames', `${sha}^1`, sha]);
  if (!r.ok) return undefined;
  const weight = new Map<string, number>();
  for (const line of r.stdout.split(/\r?\n/)) {
    const [add, del, path] = line.split('\t');
    const area = path ? areaOf(path) : undefined;
    if (!area) continue;
    const n = (Number(add) || 0) + (Number(del) || 0) || 1;
    weight.set(area, (weight.get(area) ?? 0) + n);
  }
  return [...weight].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
}
