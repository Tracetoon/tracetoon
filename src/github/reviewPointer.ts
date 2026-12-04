/** Render a useful review pointer as a stable GitHub source link when possible. */

export interface ReviewPointerLocation {
  symbol: string;
  path: string;
  line?: number;
}

const POINTER_RE =
  /^(\s*\*\*Where to start:\*\*\s*)`([^`\n]+)`\s+in\s+(?:`([^`\n]+)`|([^,\n]+?))(?=,|\.|\s+(?:which|where|that)\b|$)/gim;
const SHA_RE = /^[a-f0-9]{40,64}$/i;
const REPO_RE = /^[^/\s]+\/[^/\s]+$/;
const SAFE_PATH = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^#?\r\n]+$/;

/** Find the exact submitted line where a symbol is declared or defined. */
export function locateReviewPointer(
  root: string,
  revision: string,
  path: string,
  symbol: string,
  readBlob: (root: string, revision: string, path: string) => string | undefined,
): ReviewPointerLocation | undefined {
  if (!SHA_RE.test(revision) || !SAFE_PATH.test(path)) return undefined;
  const source = readBlob(root, revision, path);
  if (source === undefined) return undefined;
  const escaped = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const declaration = new RegExp(
    `\\b(?:function|class|interface|type|enum|const|let|var)\\s+${escaped}\\b|\\b${escaped}\\s*(?:=|\\()`,
  );
  const lines = source.split(/\r?\n/);
  const matches = lines.flatMap((line, i) => (declaration.test(line) ? [i + 1] : []));
  return matches.length === 1 ? { symbol, path, line: matches[0] } : undefined;
}

/**
 * Link only the conventional optional `Where to start` pointer. The body stays
 * untouched when the repository, submitted revision, file, or line is not
 * trustworthy, so a useful pointer can still be published as plain text.
 */
export function linkReviewPointer(
  body: string,
  opts: {
    repo?: string;
    revision: string;
    root: string;
    readBlob: (root: string, revision: string, path: string) => string | undefined;
  },
): string {
  if (!opts.repo || !REPO_RE.test(opts.repo) || !SHA_RE.test(opts.revision)) return body;
  return body.replace(
    POINTER_RE,
    (match, lead: string, symbol: string, quotedPath: string, plainPath: string) => {
      const path = (quotedPath ?? plainPath).trim();
      const location = locateReviewPointer(
        opts.root,
        opts.revision,
        path,
        symbol,
        opts.readBlob,
      );
      if (!location?.line) return match;
      const encodedPath = path
        .split('/')
        .map((part) => encodeURIComponent(part))
        .join('/');
      const url = `https://github.com/${opts.repo}/blob/${opts.revision}/${encodedPath}#L${location.line}`;
      return `${lead}[\`${symbol}\`](${url}) in \`${path}\``;
    },
  );
}
