import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  liftCheckAnswer,
  parseComicAnswer,
  repairJson,
} from '../src/comic/answerJson.ts';
import { checkProblems, GATES } from '../src/comic/judging.ts';

describe('repairJson', () => {
  test('appends the missing closers in order', () => {
    expect(repairJson('{"a":{"b":[1,{"c":2}')).toBe('{"a":{"b":[1,{"c":2}]}}');
    expect(repairJson('  {"a":[1,2]  ')).toBe('{"a":[1,2]}');
  });

  test('ignores brackets and escaped quotes inside strings', () => {
    const t = '{"a":"}]{[ \\" }","b":{"c":"x\\\\"}';
    expect(repairJson(t)).toBe(t + '}');
    expect(JSON.parse(repairJson(t)!)).toEqual({ a: '}]{[ " }', b: { c: 'x\\' } });
  });

  test('refuses mismatched brackets, an unterminated string and trailing garbage', () => {
    expect(repairJson('{"a":[1}')).toBeUndefined();
    expect(repairJson('{"a":1}}')).toBeUndefined();
    expect(repairJson('{"a":"open')).toBeUndefined();
    expect(repairJson('{"a":1} and more')).toBeUndefined();
    expect(repairJson('{"a":1,')).toBeUndefined(); // still not JSON once closed
    expect(repairJson('prose {"a":1')).toBeUndefined();
  });

  test('valid JSON comes back unchanged', () => {
    const t = '{"a":[1,{"b":"}"}]}';
    expect(repairJson(t)).toBe(t);
  });
});

describe('parseComicAnswer', () => {
  test('repairs a reply after prose or in a fence, and names the parse error when it cannot', () => {
    expect(parseComicAnswer('Here it is: {"a":{"b":1}')).toEqual({ a: { b: 1 } });
    expect(parseComicAnswer('```json\n{"a":[1]\n```')).toEqual({ a: [1] });
    expect(() => parseComicAnswer('{"a":[1}')).toThrow(/JSON|Expected|Unexpected/i);
    expect(() => parseComicAnswer('no json here')).toThrow();
  });
});

describe('liftCheckAnswer', () => {
  test('moves prMeaning and issues out of gates only when missing at the top', () => {
    const gates = Object.fromEntries(
      GATES.map((g) => [g, { state: 'pass', reason: 'r' }]),
    );
    const top = { state: 'assessed', score: 5, reason: 'top' };
    const v: any = liftCheckAnswer({
      gates: {
        ...gates,
        prMeaning: { state: 'assessed', score: 1, reason: 'in' },
        issues: [],
      },
      prMeaning: top,
    });
    expect(v.prMeaning).toBe(top);
    expect(v.issues).toEqual([]);
    expect(Object.keys(v.gates)).toEqual([...GATES, 'prMeaning']);
    expect(liftCheckAnswer(null)).toBeNull();
    expect(liftCheckAnswer([1])).toEqual([1]);
  });

  test('replays a real checker reply (nested and one brace short) into a valid check', () => {
    const raw = readFileSync(
      join(import.meta.dir, 'fixtures', 'comic-check-nested-gates.json'),
      'utf8',
    );
    expect(() => JSON.parse(raw)).toThrow();
    const v: any = liftCheckAnswer(parseComicAnswer(raw));
    expect(Object.keys(v).sort()).toEqual(['gates', 'issues', 'prMeaning']);
    expect(Object.keys(v.gates)).toEqual([...GATES]);
    expect(checkProblems(v)).toEqual([]);
    expect(v.prMeaning.score).toBe(4);
    expect(v.issues).toHaveLength(3);
  });
});
