/**
 * The replies of a fake comic author and fake comic judges, for the fake
 * `claude -p` and `codex exec` stand-ins when `tracetoon comic run` starts
 * them. Never calls a model.
 *
 * FAKE_COMIC_AUTHOR_FIRST=bad: the author's first reply fails comic check, so
 * a correction round is exercised.
 * FAKE_COMIC_CHECK=nested-gates: the checker replies in the broken shape seen
 * on real runs (prMeaning and issues nested in gates, one closing brace short).
 * FAKE_COMIC_FLAT=first: the observer finds every comic but the concept
 * retry's flat, and the comparator prefers the retry's comic, so the loop's
 * one concept retry is exercised.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BLIND_DIMENSIONS, GATES } from '../src/comic/judging.ts';
import { pageText } from '../src/comic/script.ts';
import type { ComicScript } from '../src/comic/types.ts';
import { pageScript } from './pageScript.ts';

export const COMIC_RUN_MARK = 'You were started by `tracetoon comic run`';
/** The title the concept retry's author gives its different concept. */
export const RETRY_TITLE = 'The Second Idea';
/** Its headline: the fake image tool draws different art when the prompt letters it. */
export const RETRY_HEADLINE = 'A WHOLE NEW JOKE';
const RETRY_ASK = 'Write a different concept';

const retryScript = () =>
  pageScript({
    title: RETRY_TITLE,
    headline: RETRY_HEADLINE,
    synopsis: 'A different joke about the same link.',
  });
const titleOf = (runDir: string, candidate: string) =>
  (JSON.parse(readFileSync(join(runDir, 'candidates', candidate, 'comic.json'), 'utf8')) as ComicScript).title;

/** The reply for a comic-run prompt, or undefined when the prompt is something else. */
export function comicReply(prompt: string): string | undefined {
  // Corrections and rewrites go to the same (resumed) author session, without the mark.
  const followUp =
    prompt.startsWith('`tracetoon comic check` found these problems') ||
    prompt.startsWith('The quality loop asks');
  if (!prompt.includes(COMIC_RUN_MARK) && !followUp) return undefined;
  if (prompt.includes('as the comic author') || prompt.includes('found these problems')) {
    const bad =
      process.env.FAKE_COMIC_AUTHOR_FIRST === 'bad' && !prompt.includes('found these problems');
    return JSON.stringify({
      design: { concepts: ['one', 'two', 'three'], chosen: 1 },
      comic: bad
        ? { ...pageScript(), v: 1 }
        : process.env.FAKE_COMIC_FLAT === 'first' && prompt.includes(RETRY_ASK)
          ? retryScript()
          : pageScript(),
    });
  }
  if (!prompt.includes('found these problems') && prompt.includes('The quality loop asks'))
    return JSON.stringify({ design: {}, comic: pageScript() });
  // Either separator: the packet names its files with the platform's own (backslashes on Windows).
  const m = /(\S+)[\\/]judge[\\/](observe|phone|check|compare|misread)-(c\d+)(?:-(c\d+)-(\d))?/.exec(prompt);
  if (!m) return '{}';
  const [, runDir, stage, candidate, other, order] = m;
  const flat = (c: string) => process.env.FAKE_COMIC_FLAT === 'first' && titleOf(runDir!, c) !== RETRY_TITLE;
  if (stage === 'misread') return JSON.stringify({ state: 'clear', items: [] });
  if (stage === 'observe')
    return JSON.stringify({
      panels: ['a developer and a glowing link'],
      text: [],
      apparentChange: 'a path became a link',
      mechanism: {
        state: 'none-identifiable',
        visibleSituation: 'before and after',
        devices: [],
        essentialClues: [],
        interpretation: 'none',
      },
      scores: Object.fromEntries(
        BLIND_DIMENSIONS.map((d) => [
          d,
          { state: 'assessed', score: d === 'amusement' && flat(candidate!) ? 2 : 4, reason: 'r' },
        ]),
      ),
    });
  if (stage === 'phone') {
    const script = JSON.parse(
      readFileSync(join(runDir!, 'candidates', candidate!, 'comic.json'), 'utf8'),
    ) as ComicScript;
    return JSON.stringify({
      items: pageText(script).map((words) => ({ panel: null, words, legible: 'yes' })),
      unreadable: [],
    });
  }
  if (stage === 'check' && process.env.FAKE_COMIC_CHECK === 'nested-gates') {
    // The shape real checkers sent: prMeaning and issues inside gates, one closing brace short.
    const gates = Object.fromEntries(GATES.map((g) => [g, { state: 'pass', reason: 'r' }]));
    const nested = JSON.stringify({
      gates: { ...gates, prMeaning: { state: 'assessed', score: 4, reason: 'r' }, issues: [] },
    });
    return nested.slice(0, -1);
  }
  if (stage === 'check')
    return JSON.stringify({
      gates: Object.fromEntries(GATES.map((g) => [g, { state: 'pass', reason: 'r' }])),
      prMeaning: { state: 'assessed', score: 4, reason: 'r' },
      issues: [],
    });
  if (stage === 'compare' && other && flat(candidate!) !== flat(other)) {
    // Order 1 shows the first-named candidate as A; order 2 swaps them.
    const a = order === '1' ? candidate! : other;
    return JSON.stringify({ preference: flat(a) ? 'B' : 'A', reason: 'r' });
  }
  return JSON.stringify({ preference: 'tie', reason: 'r' });
}
