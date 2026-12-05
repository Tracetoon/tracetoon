/**
 * Release notes written mechanically from the PRs a release ships, for the
 * places a release is announced: a GitHub release body, a CHANGELOG entry,
 * or a one-paragraph reason (this repo's release-promotion.json). PRs
 * reverted later in the same release are left out. Titles are written as
 * their authors gave them; nothing is summarized or invented.
 */
import type { ReleaseGroup } from './groups.ts';
import type { ReleasedPr } from './prs.ts';
import { contributors } from './evidence.ts';

export type NotesFormat = 'github' | 'changelog' | 'reason';
export const NOTES_FORMATS: readonly NotesFormat[] = ['github', 'changelog', 'reason'];

export interface NotesInput {
  since: string;
  prs: ReleasedPr[];
  groups: ReleaseGroup[];
  /** The version being released, for the changelog heading. */
  version?: string;
  /** The changelog date (YYYY-MM-DD); today when absent. */
  date?: string;
}

/** A title as one line of Markdown: no line breaks, and no stray list or heading marks. */
const line = (s: string) => s.replace(/\s+/g, ' ').replace(/^[#>*-]+\s*/, '').trim();

function grouped(input: NotesInput): { title: string; prs: ReleasedPr[] }[] {
  const by = new Map(input.prs.filter((p) => !p.reverted).map((p) => [p.number, p]));
  return input.groups
    .map((g) => ({ title: g.title, prs: g.prs.flatMap((n) => (by.has(n) ? [by.get(n)!] : [])) }))
    .filter((g) => g.prs.length);
}

export function releaseNotes(input: NotesInput, format: NotesFormat): string {
  const groups = grouped(input);
  const kept = groups.flatMap((g) => g.prs);
  if (format === 'reason') {
    if (!kept.length) return `No pull requests were merged since ${input.since}.`;
    const items = kept.map((p) => `${line(p.title)} (#${p.number})`);
    return `The release carries ${kept.length} pull request${kept.length === 1 ? '' : 's'} merged since ${input.since}: ${items.join('; ')}.`;
  }
  const out: string[] = [];
  if (format === 'changelog')
    out.push(`## ${input.version ?? 'Unreleased'} - ${input.date ?? new Date().toISOString().slice(0, 10)}`, '');
  for (const g of groups) {
    out.push(`### ${g.title}`, '');
    for (const p of g.prs)
      out.push(
        format === 'github'
          ? `- ${line(p.title)} (#${p.number})${p.author ? ` by @${p.author}` : ''}`
          : `- ${line(p.title)} (#${p.number})`,
      );
    out.push('');
  }
  if (!kept.length) out.push(`No pull requests were merged since ${input.since}.`, '');
  const names = contributors(kept);
  if (format === 'github' && names.length)
    out.push(`**Contributors:** ${names.map((n) => `@${n}`).join(', ')}`, '');
  if (format === 'github') out.push(`**Since:** ${input.since}`);
  return out.join('\n').trimEnd();
}
