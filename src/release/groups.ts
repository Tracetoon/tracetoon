/**
 * Released PRs grouped the way release notes read: breaking changes, features,
 * fixes, docs, dependencies, maintenance. A PR's labels decide first, then a
 * conventional-commit prefix in its title ("feat:", "fix(cli)!:"), then it
 * goes under "Other changes".
 */
import type { ReleasedPr } from './prs.ts';

export type GroupId = 'breaking' | 'features' | 'fixes' | 'docs' | 'deps' | 'maintenance' | 'other';

export const GROUP_TITLES: Record<GroupId, string> = {
  breaking: 'Breaking changes',
  features: 'Features',
  fixes: 'Fixes',
  docs: 'Documentation',
  deps: 'Dependencies',
  maintenance: 'Maintenance',
  other: 'Other changes',
};

const ORDER: GroupId[] = ['breaking', 'features', 'fixes', 'docs', 'deps', 'maintenance', 'other'];

const LABELS: [RegExp, GroupId][] = [
  [/^(?:breaking(?:[ -]change)?|semver[:-]major)$/i, 'breaking'],
  [/^(?:feature|enhancement|feat|new feature)$/i, 'features'],
  [/^(?:bug|fix|bugfix|regression)$/i, 'fixes'],
  [/^(?:docs?|documentation)$/i, 'docs'],
  [/^(?:dependencies|deps|dependency)$/i, 'deps'],
  [/^(?:chore|ci|build|maintenance|refactor|tests?|infra)$/i, 'maintenance'],
];

const PREFIXES: [RegExp, GroupId][] = [
  [/^feat\b/i, 'features'],
  [/^fix\b/i, 'fixes'],
  [/^docs?\b/i, 'docs'],
  [/^(?:deps|build\(deps\))\b/i, 'deps'],
  [/^(?:chore|ci|build|refactor|test|perf|style)\b/i, 'maintenance'],
];

/** `feat!:` / `fix(cli)!:` titles, a breaking label, or BREAKING CHANGE in the description. */
export function isBreaking(pr: ReleasedPr): boolean {
  return (
    pr.labels.some((l) => LABELS[0]![0].test(l)) ||
    /^\w+(?:\([^)]*\))?!:/.test(pr.title) ||
    /\bBREAKING[ -]CHANGES?\b/.test(pr.summary)
  );
}

export function groupOf(pr: ReleasedPr): GroupId {
  if (isBreaking(pr)) return 'breaking';
  for (const l of pr.labels) for (const [re, g] of LABELS) if (re.test(l)) return g;
  const m = /^(\w+(?:\([^)]*\))?)!?:/.exec(pr.title);
  if (m) for (const [re, g] of PREFIXES) if (re.test(m[1]!)) return g;
  return 'other';
}

export interface ReleaseGroup {
  id: GroupId;
  title: string;
  prs: number[];
}

/** Non-empty groups, in reading order, each PR in exactly one. */
export function groupPrs(prs: ReleasedPr[]): ReleaseGroup[] {
  const by = new Map<GroupId, number[]>();
  for (const pr of prs) {
    const g = groupOf(pr);
    by.set(g, [...(by.get(g) ?? []), pr.number]);
  }
  return ORDER.filter((g) => by.has(g)).map((g) => ({ id: g, title: GROUP_TITLES[g], prs: by.get(g)! }));
}
