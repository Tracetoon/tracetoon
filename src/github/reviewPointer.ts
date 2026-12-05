/**
 * Link the PR body's "Where to start" line to the submitted code: each named
 * function, class or type to its lines at the submitted commit, and each file
 * to the PR's diff (or, before the PR exists, to the file at that commit).
 *
 * Only that one line changes, and only what can be proved: a name with exactly
 * one declaration in a file that exists at the revision. Everything else stays
 * the writer's plain text, and a line that is already linked is left alone.
 */
import { createHash } from 'node:crypto';
import { blockBody, DEF } from '../graph/baseContext.ts';

export type ReadBlob = (
  root: string,
  revision: string,
  path: string,
) => string | undefined;

export interface ReviewPointerOptions {
  /** The verified target repository, `owner/name`. */
  repo?: string;
  /** The submitted commit. */
  revision: string;
  root: string;
  readBlob: ReadBlob;
  /** The PR being updated: files link into its diff. */
  prNumber?: number;
}

export interface ReviewPointerRange {
  /** 1-based, inclusive. */
  start: number;
  end: number;
}

const SHA_RE = /^[a-f0-9]{40,64}$/i;
const REPO_RE = /^[^/\s]+\/[^/\s]+$/;
const SAFE_PATH = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^#?\r\n]+$/;
/** The label, bold or not, optionally as a list item. */
const POINTER_LINE =
  /^\s{0,3}(?:[-*+]\s+)?(?:\*\*Where to start:?\*\*:?|Where to start:)/i;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
/** A backticked token already used as a link's text, a plain link, or a backticked token. */
const TOKEN = /\[`([^`\n]+)`\]\([^)\s]*\)|\[[^\]\n]*\]\([^)\n]*\)|`([^`\n]+)`/g;
const IDENT = /^[A-Za-z_$][\w$]*$/;

/**
 * A link this module put into the body, with the verified parts it was built
 * from. The leak scan sets aside exactly these URLs (see `ownLinkUrl`): a
 * permalink holds a commit id and a diff anchor holds a path hash, neither of
 * them secret, but the opaque-token filter can't tell them from one.
 */
export type ReviewLink = ReviewLinkParts & { url: string };
export type ReviewLinkParts =
  | {
      kind: 'blob';
      repo: string;
      revision: string;
      path: string;
      lines?: ReviewPointerRange;
    }
  | { kind: 'diff'; repo: string; prNumber: number; path: string };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const looksLikePath = (t: string) =>
  !/\s/.test(t) && (t.includes('/') || /\.[A-Za-z0-9]+$/.test(t)) && SAFE_PATH.test(t);
const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** GitHub's anchor for a file in a PR's "Files changed" view. */
export function diffAnchor(path: string): string {
  return `diff-${createHash('sha256').update(path).digest('hex')}`;
}

const blobUrl = (repo: string, revision: string, path: string) =>
  `https://github.com/${repo}/blob/${revision}/${encodePath(path)}`;
const lineFragment = (r: ReviewPointerRange) =>
  r.start === r.end ? `L${r.start}` : `L${r.start}-L${r.end}`;
const isLine = (n: unknown) => Number.isInteger(n) && (n as number) > 0;

/**
 * The URL a link entry stands for, rebuilt from its parts after checking each
 * one again; undefined when any part is not what the linker could have made.
 * The leak scan exempts a link only when this equals the URL it was handed, so
 * a hand-typed lookalike, another repository or commit, or an anchor that is
 * not the SHA-256 of the linked path is never set aside.
 */
export function ownLinkUrl(link: ReviewLinkParts): string | undefined {
  if (!REPO_RE.test(link.repo) || !SAFE_PATH.test(link.path)) return undefined;
  if (link.kind === 'diff') {
    if (!isLine(link.prNumber)) return undefined;
    return `https://github.com/${link.repo}/pull/${link.prNumber}/files#${diffAnchor(link.path)}`;
  }
  if (!SHA_RE.test(link.revision)) return undefined;
  const base = blobUrl(link.repo, link.revision, link.path);
  if (!link.lines) return base;
  const { start, end } = link.lines;
  if (!isLine(start) || !isLine(end) || end < start) return undefined;
  return `${base}#${lineFragment(link.lines)}`;
}

/** Whether `line` declares `name` (never a call or a use of it). */
export function declares(line: string, name: string): boolean {
  const n = escapeRe(name);
  // Classes, interfaces, type aliases and enums.
  if (
    new RegExp(
      `^\\s*(?:export\\s+)?(?:declare\\s+)?(?:default\\s+)?(?:abstract\\s+)?(?:class|interface|type|enum)\\s+${n}(?![\\w$])`,
    ).test(line)
  )
    return true;
  // Variables (and the arrow functions they hold).
  if (new RegExp(`^\\s*(?:export\\s+)?(?:const|let|var)\\s+${n}\\s*[:=]`).test(line))
    return true;
  // Functions and methods: a definition line whose defined name is this one.
  return (
    DEF.test(line) &&
    new RegExp(
      `^\\s*(?:(?:export|default|async|public|private|protected|static|override|suspend|abstract|readonly|get|set|pub(?:\\(\\w+\\))?)\\s+)*` +
        `(?:function\\s*\\*?\\s*|def\\s+|fn\\s+|func\\s+(?:\\([^)]*\\)\\s*)?)?${n}\\s*[<(]`,
    ).test(line)
  );
}

/**
 * The lines of the one declaration of `symbol` in `source`, from its first line
 * to where it closes; undefined when there is none or more than one.
 */
export function declarationRange(
  source: string,
  symbol: string,
): ReviewPointerRange | undefined {
  const lines = source.split(/\r?\n/);
  const at = lines.flatMap((line, i) => (declares(line, symbol) ? [i] : []));
  if (at.length !== 1) return undefined;
  const body = blockBody(lines, at[0]!);
  while (body.length && !lines[body[body.length - 1]!]!.trim()) body.pop();
  return { start: at[0]! + 1, end: (body[body.length - 1] ?? at[0]!) + 1 };
}

interface Token {
  start: number;
  end: number;
  text: string;
  linked: boolean;
}

/** Link the tokens of one "Where to start" line. */
function linkLine(
  line: string,
  opts: ReviewPointerOptions,
  read: (p: string) => string | undefined,
  record: (link: ReviewLinkParts) => string | undefined,
): string {
  const tokens: Token[] = [];
  for (const m of line.matchAll(TOKEN)) {
    const text = m[1] ?? m[2];
    if (text === undefined) continue; // a link with other text
    tokens.push({
      start: m.index,
      end: m.index + m[0].length,
      text,
      linked: m[1] !== undefined,
    });
  }
  const isPath = tokens.map((t) => looksLikePath(t.text));
  const repo = opts.repo!;
  const replacements = new Map<Token, string>();
  tokens.forEach((t, i) => {
    if (t.linked) return;
    if (isPath[i]) {
      if (read(t.text) === undefined) return;
      const url = opts.prNumber
        ? record({ kind: 'diff', repo, prNumber: opts.prNumber, path: t.text })
        : record({ kind: 'blob', repo, revision: opts.revision, path: t.text });
      if (url) replacements.set(t, `[\`${t.text}\`](${url})`);
      return;
    }
    // A symbol belongs to the nearest file named after it on the line.
    const name = t.text.replace(/\(\)$/, '');
    if (!IDENT.test(name)) return;
    const fileAt = isPath.indexOf(true, i + 1);
    if (fileAt < 0) return;
    const path = tokens[fileAt]!.text;
    const source = read(path);
    if (source === undefined) return;
    const range = declarationRange(source, name);
    if (!range) return;
    const url = record({
      kind: 'blob',
      repo,
      revision: opts.revision,
      path,
      lines: range,
    });
    if (url) replacements.set(t, `[\`${t.text}\`](${url})`);
  });
  let out = '';
  let from = 0;
  for (const t of tokens) {
    const r = replacements.get(t);
    if (r === undefined) continue;
    out += line.slice(from, t.start) + r;
    from = t.end;
  }
  return out + line.slice(from);
}

/**
 * Link the body's first "Where to start" line (outside code blocks). The body
 * stays untouched when the repository, revision, file or declaration is not
 * trustworthy, so a useful pointer can still be published as plain text.
 */
export function linkReviewPointer(body: string, opts: ReviewPointerOptions): string {
  return linkReviewPointerWithLinks(body, opts).body;
}

/**
 * `linkReviewPointer`, also reporting each link it inserted, built only from
 * the verified repository, the submitted commit, a path readable at that
 * commit and the declaration's line numbers. Links already in the body and
 * names left as plain text are not reported.
 */
export function linkReviewPointerWithLinks(
  body: string,
  opts: ReviewPointerOptions,
): { body: string; links: ReviewLink[] } {
  const links: ReviewLink[] = [];
  const unchanged = { body, links };
  if (!opts.repo || !REPO_RE.test(opts.repo) || !SHA_RE.test(opts.revision))
    return unchanged;
  if (
    opts.prNumber !== undefined &&
    !(Number.isInteger(opts.prNumber) && opts.prNumber > 0)
  )
    opts = { ...opts, prNumber: undefined };
  const blobs = new Map<string, string | undefined>();
  const read = (path: string) => {
    if (!SAFE_PATH.test(path)) return undefined;
    if (!blobs.has(path)) blobs.set(path, opts.readBlob(opts.root, opts.revision, path));
    return blobs.get(path);
  };
  const lines = body.split('\n');
  let fence: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    const f = FENCE.exec(lines[i]!)?.[1];
    if (f) {
      if (!fence) fence = f;
      else if (f[0] === fence[0] && f.length >= fence.length) fence = undefined;
      continue;
    }
    if (fence || !POINTER_LINE.test(lines[i]!)) continue;
    const record = (link: ReviewLinkParts) => {
      const url = ownLinkUrl(link);
      if (url) links.push({ ...link, url });
      return url;
    };
    lines[i] = linkLine(lines[i]!, opts, read, record);
    return { body: lines.join('\n'), links };
  }
  return unchanged;
}
