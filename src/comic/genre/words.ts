/**
 * Word lists instead of regular expressions. Genre packages are data that
 * users write and submit, so they never carry a regex (a hostile or careless
 * one can hang the check). A package lists words and short phrases; the engine
 * compiles them into one escaped, word-bounded pattern that runs in linear time:
 *
 * - matching ignores case, and a space, hyphen or underscore between words
 *   matches any run of those ("first run" matches "first-run");
 * - `*` at the start or end of a word stands for any letters or digits
 *   (`bureaucra*`, `*folk`);
 * - `#` stands for a number (`v#`, `form #`, `#x`).
 */

/** A compiled word list. */
export interface WordMatcher {
  /** Whether any word or phrase occurs in the text. */
  test(text: string): boolean;
  /** The first occurrence, as written in the text. */
  exec(text: string): string | undefined;
}

/** Characters a listed word may use, besides letters and digits. */
const WORD = /^(?:[*#]?[\p{L}\p{N}][\p{L}\p{N}'’.&+#]*[*]?|#[*]?)$/u;
export const MAX_WORD_CHARS = 60;

/** Why a listed word can't be compiled, or undefined when it's fine. */
export function wordProblem(phrase: string): string | undefined {
  if (typeof phrase !== 'string' || !phrase.trim()) return 'must be a non-empty word or phrase';
  if (phrase.length > MAX_WORD_CHARS) return `keep it under ${MAX_WORD_CHARS} characters`;
  for (const token of phrase.trim().split(/[\s_-]+/)) {
    if (!WORD.test(token)) return `"${token}" isn't a word: use letters and digits, with * for any letters at a word's start or end and # for a number`;
    if (token.slice(1, -1).includes('*')) return `"${token}": * goes only at a word's start or end`;
  }
  return undefined;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function tokenPattern(token: string): string {
  const lead = token.startsWith('*') ? '[\\p{L}\\p{N}]*' : '';
  const tail = token.length > 1 && token.endsWith('*') ? '[\\p{L}\\p{N}]*' : '';
  const core = token.slice(lead ? 1 : 0, tail ? -1 : undefined);
  const body = core
    .split('#')
    .map((part) => escape(part).replace(/['’]/g, "['’]"))
    .join('\\d+');
  return `${lead}${body}${tail}`;
}

/** The pattern for one phrase: its tokens joined by runs of spaces, hyphens or underscores. */
function phrasePattern(phrase: string): string {
  return phrase
    .trim()
    .toLowerCase()
    .split(/[\s_-]+/)
    .map(tokenPattern)
    .join('[\\s_-]+');
}

/** Compiles a word list; words that fail `wordProblem` are skipped (the validator reports them). */
export function wordMatcher(words: readonly string[] | undefined): WordMatcher {
  const ok = (words ?? []).filter((w) => !wordProblem(w));
  if (!ok.length) return { test: () => false, exec: () => undefined };
  // Word boundaries that understand any script: no letter or digit just before or after.
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${ok.map(phrasePattern).join('|')})(?![\\p{L}\\p{N}_])`, 'iu');
  return {
    test: (text) => re.test(text),
    exec: (text) => re.exec(text)?.[0],
  };
}
