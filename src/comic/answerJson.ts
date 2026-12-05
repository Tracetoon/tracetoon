/**
 * Reading comic judge answers. Judges reply in JSON; this is a little more
 * forgiving than `extractJson` for one failure seen on real runs, and only for
 * comic judge answers (review import keeps its strict reading).
 *
 * Observed: in 6 of 10 real check sessions the model nested `prMeaning` and
 * `issues` inside `gates` and dropped one closing brace:
 * `{"gates":{"factualIntegrity":{…},…,"prMeaning":{…},"issues":[…]}`. The
 * content was a usable answer; the loop discarded it and ended unresolved.
 * So: append missing closers when that is the only thing wrong, and lift those
 * two keys back to the top of a check answer. Everything still goes through
 * the normal validation (checkProblems etc.); nothing unvalidated is accepted.
 */
import { extractJson } from '../commands/reviewRun.ts';

/** The top-level keys each judge task kind answers with (as its packet's schema gives them). */
export const ANSWER_KEYS: Record<string, string[]> = {
  misread: ['state', 'items'],
  observe: ['panels', 'text', 'apparentChange', 'mechanism', 'scores'],
  check: ['gates', 'prMeaning', 'issues'],
  compare: ['preference', 'reason'],
};

/**
 * JSON text with its missing trailing closers appended, or undefined when it
 * can't be repaired that way. String-aware (quotes and escapes respected).
 * Refuses mismatched brackets, an unterminated string, text after the
 * outermost value closes, or anything else JSON.parse still rejects. Valid
 * JSON comes back unchanged.
 */
export function repairJson(text: string): string | undefined {
  const t = text.trim();
  if (!t.startsWith('{') && !t.startsWith('[')) return undefined;
  const open: string[] = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') open.push('}');
    else if (ch === '[') open.push(']');
    else if (ch === '}' || ch === ']') {
      if (open.pop() !== ch) return undefined; // mismatched or one closer too many
      if (!open.length && t.slice(i + 1).trim()) return undefined; // trailing garbage
    }
  }
  if (inString) return undefined;
  const fixed = t + open.reverse().join('');
  try {
    JSON.parse(fixed);
    return fixed;
  } catch {
    return undefined;
  }
}

/** The first line of the error JSON.parse gives for this text. */
export function jsonError(text: string): string {
  try {
    JSON.parse(text.trim());
    return '';
  } catch (e) {
    return String((e as Error).message ?? e).split('\n')[0]!;
  }
}

/**
 * A comic judge's answer from its reply: `extractJson`, else one repair of
 * the reply (whole, fenced, or from the first `{`). Throws with the parser's
 * own error when neither works.
 */
export function parseComicAnswer(text: string): unknown {
  try {
    return extractJson(text);
  } catch {
    /* one repair below */
  }
  const tries = [text];
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  if (fence) tries.push(fence[1]!);
  const a = text.indexOf('{');
  if (a > 0) tries.push(text.slice(a));
  for (const t of tries) {
    const fixed = repairJson(t);
    if (fixed !== undefined) return JSON.parse(fixed);
  }
  const start = a >= 0 ? text.slice(a) : text;
  throw new Error(jsonError(start) || 'the reply is not a JSON object');
}

/** A check answer with `prMeaning`/`issues` lifted out of `gates` when only found there. */
export function liftCheckAnswer(v: unknown): unknown {
  const o = v as Record<string, any>;
  const gates = o?.gates;
  if (
    !o ||
    typeof o !== 'object' ||
    Array.isArray(o) ||
    !gates ||
    typeof gates !== 'object'
  )
    return v;
  for (const k of ['prMeaning', 'issues'])
    if (!(k in o) && k in gates) {
      o[k] = gates[k];
      delete gates[k];
    }
  return v;
}
