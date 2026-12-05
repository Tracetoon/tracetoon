/**
 * `tracetoon release prs`: the pull requests a release carries, from the
 * previous release's tag (or `--since`) to `--to` (default HEAD), grouped the
 * way release notes read. Read-only: it reads git and lists PRs on GitHub.
 */
import { resolveTarget } from '../github/target.ts';
import { NoReleaseBoundary, releaseRange, type ReleaseRange } from '../release/boundary.ts';
import { groupPrs, type ReleaseGroup } from '../release/groups.ts';
import { releasedPrs, type ReleasePrs } from '../release/prs.ts';
import { repository } from '../workflow/state.ts';
import { emit, UserError, type OutOpts } from './output.ts';

export interface ReleasePrsOpts extends OutOpts {
  since?: string;
  to?: string;
  offline?: boolean;
}

export interface ReleaseListing extends ReleasePrs {
  range: ReleaseRange;
  groups: ReleaseGroup[];
}

export function releaseListing(cwd: string, opts: ReleasePrsOpts = {}): ReleaseListing {
  const repo = repository(cwd);
  let range: ReleaseRange;
  try {
    range = releaseRange(repo.root, opts.to ?? 'HEAD', { since: opts.since });
  } catch (e) {
    if (e instanceof NoReleaseBoundary)
      throw new UserError(e.message, 1, {
        code: 'NO_RELEASE_BOUNDARY',
        fix: 'tracetoon release prs --since <previous release tag or commit>',
      });
    throw e;
  }
  const target = opts.offline ? undefined : resolveTarget(repo.root);
  const found = releasedPrs(repo.root, range, { offline: opts.offline, repo: target?.repo });
  return { range, ...found, groups: groupPrs(found.prs) };
}

export function releasePrsCmd(cwd: string, opts: ReleasePrsOpts): void {
  const l = releaseListing(cwd, opts);
  emit(opts, l, () => {
    const byNumber = new Map(l.prs.map((p) => [p.number, p]));
    const how =
      l.range.method === 'tag-off-branch'
        ? `${l.range.since}, counted from where its branch left this one`
        : l.range.since;
    const lines = [
      `${l.prs.length} pull request${l.prs.length === 1 ? '' : 's'} since ${how}:`,
    ];
    for (const g of l.groups) {
      lines.push('', `${g.title}:`);
      for (const n of g.prs) {
        const p = byNumber.get(n)!;
        lines.push(`  #${p.number} ${p.title}${p.author ? ` (${p.author})` : ''}`);
      }
    }
    if (l.direct.length) {
      lines.push('', 'Commits with no pull request:');
      for (const c of l.direct) lines.push(`  ${c.sha.slice(0, 12)} ${c.subject}`);
    }
    if (l.range.excluded.length)
      lines.push(
        '',
        `Left out as the previous release's own PR: ${l.range.excluded.map((c) => c.subject).join('; ')}`,
      );
    for (const w of l.warnings) lines.push('', w);
    return lines.join('\n');
  });
}
