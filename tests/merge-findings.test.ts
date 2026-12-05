import { describe, expect, test } from 'bun:test';
import {
  mergedMarkdown,
  mergeFindings,
  mergedLine,
  nearDuplicateQuote,
} from '../src/contribution/mergeFindings.ts';
import type { LeanFinding } from '../src/contribution/leanReview.ts';

const claim = (
  quote: string,
  verdict: LeanFinding['verdict'],
  evidence: string,
  fix = 'Fix it.',
): LeanFinding => ({ kind: 'claim', quote, verdict, evidence, fix });

describe('merged findings', () => {
  test('near-duplicate quotes', () => {
    expect(nearDuplicateQuote('Adds a cache.', 'adds a  cache')).toBe(true);
    expect(
      nearDuplicateQuote(
        'the parser retries three times',
        'Now the parser retries three times on error',
      ),
    ).toBe(true);
    expect(nearDuplicateQuote('adds a cache', 'removes the old cache layer')).toBe(false);
    expect(nearDuplicateQuote('cache', 'the cache is gone')).toBe(false);
  });

  test('dedupes across passes, keeps the strongest verdict, orders claims before omissions', () => {
    const list = mergeFindings([
      {
        label: 'general',
        findings: [
          {
            kind: 'omission',
            verdict: 'missing',
            evidence: 'CH2',
            fix: 'Mention the flag.',
          },
          claim('Adds a cache.', 'unsupported', 'diff:4'),
          claim('Tests cover the retry path.', 'overstated', 'diff:20'),
        ],
      },
      {
        label: 'lens d',
        findings: [
          claim('adds a cache', 'contradicted', 'diff:4 | src/a.ts:9', 'It removes one.'),
          { kind: 'omission', verdict: 'missing', evidence: ['CH2'], fix: 'Say it.' },
        ],
      },
    ]);
    expect(list.total).toBe(5);
    expect(list.duplicates).toBe(2);
    expect(list.items.map((i) => i.verdict)).toEqual([
      'contradicted',
      'overstated',
      'missing',
    ]);
    expect(list.items[0]).toMatchObject({
      quote: 'adds a cache',
      evidence: ['diff:4', 'src/a.ts:9'],
      fix: 'It removes one.',
      passes: ['general', 'lens d'],
    });
    expect(list.items[2]!.passes).toEqual(['general', 'lens d']);
    const md = mergedMarkdown('r1', list);
    expect(md).toContain(
      '1. contradicted — "adds a cache" — diff:4 | src/a.ts:9 — fix: It removes one. — [general, lens d]',
    );
    expect(md).toContain(
      '3. missing (omission) — CH2 — fix: Mention the flag. — [general, lens d]',
    );
    expect(md).toContain('2 duplicate(s) merged');
  });

  test('never caps claim findings; skips fixed claims', () => {
    const findings = Array.from({ length: 15 }, (_, i) =>
      claim(`distinct sentence number ${i} about thing${i}`, 'unsupported', `diff:${i}`),
    );
    const list = mergeFindings([{ label: 'general', findings }], {
      isFixed: (f) => f.quote!.includes('number 0 '),
    });
    expect(list.fixed).toBe(1);
    expect(list.items).toHaveLength(14);
    expect(list.items.every((m) => m.kind === 'claim')).toBe(true);
    expect(list.deferred).toHaveLength(0);
    expect(list.dropped).toBe(0);
    const md = mergedMarkdown('r1', list);
    expect(md).toContain('14 finding(s) (14 claims) from 1 pass(es)');
    expect(md).toContain('1 already fixed');
    expect(md).not.toContain('Also reported');
  });

  test('claims beyond the cap stay; omissions over it are listed and counted, not lost', () => {
    const claims = Array.from({ length: 13 }, (_, i) =>
      claim(`claim sentence number ${i} about thing${i}`, 'overstated', `diff:${i}`),
    );
    const omissions: LeanFinding[] = Array.from({ length: 4 }, (_, i) => ({
      kind: 'omission',
      verdict: 'missing',
      evidence: `CH${i}`,
      fix: `Mention change ${i}.`,
    }));
    // Omissions first in the input: order, not input position, decides.
    const list = mergeFindings([{ label: 'general', findings: [...omissions, ...claims] }]);
    expect(list.items).toHaveLength(13);
    expect(list.items.every((m) => m.kind === 'claim')).toBe(true);
    expect(list.deferred.map((m) => m.evidence[0])).toEqual(['CH0', 'CH1', 'CH2', 'CH3']);
    expect(list.dropped).toBe(4);
    const md = mergedMarkdown('r1', list);
    expect(md).toContain(
      '13 finding(s) (13 claims) from 1 pass(es) (general); 4 more over the cap of 12 (4 omissions), listed under "Also reported".',
    );
    const [main, also] = md.split('## Also reported (not required this pass)');
    expect(main).toContain('13. overstated');
    expect(also).toContain('14. missing (omission) — CH0 — fix: Mention change 0. — [general]');
    expect(also).toContain('17. missing (omission) — CH3');
  });

  test('omissions fill the cap after the claims; the rest go under Also reported', () => {
    const claims = Array.from({ length: 5 }, (_, i) =>
      claim(`claim sentence number ${i} about thing${i}`, 'unsupported', `diff:${i}`),
    );
    const omissions: LeanFinding[] = Array.from({ length: 13 }, (_, i) => ({
      kind: 'omission',
      verdict: 'missing',
      evidence: `CH${i}`,
      fix: `Mention change ${i}.`,
    }));
    const list = mergeFindings([{ label: 'lens d', findings: [...claims, ...omissions] }]);
    expect(list.items).toHaveLength(12);
    expect(list.items.filter((m) => m.kind === 'claim')).toHaveLength(5);
    expect(list.deferred).toHaveLength(6);
    expect(list.total).toBe(list.items.length + list.deferred.length);
    const md = mergedMarkdown('r1', list);
    expect(md).toContain('12 finding(s) (5 claims, 7 omissions)');
    expect(md).toContain('6 more over the cap of 12 (6 omissions), listed under "Also reported"');
    for (let i = 0; i < 13; i++) expect(md).toContain(`CH${i} — fix: Mention change ${i}.`);
  });
});

describe('an omission only a commit message backs', () => {
  test('is listed as a suggestion, not a fact', () => {
    const base = {
      kind: 'omission' as const,
      verdict: 'missing' as const,
      quote: 'x',
      fix: 'add it',
      passes: ['general'],
    };
    expect(mergedLine({ ...base, evidence: ['commit:abc123#2'] }, 0)).toContain(
      'suggestion, not a fact',
    );
    expect(mergedLine({ ...base, evidence: ['diff:12'] }, 0)).not.toContain('suggestion');
  });
  test('the reviewer guides limit omissions to what a reviewer needs, one short clause each', () => {
    const { readFileSync } = require('node:fs');
    const { resolve } = require('node:path');
    const read = (f: string) =>
      readFileSync(
        resolve(import.meta.dir, '../plugin/skills/tracetoon/references', f),
        'utf8',
      ).replace(/\s+/g, ' ');
    for (const f of ['reviewer-lean.md', 'reviewer-lens-c.md', 'reviewer-lens-d.md']) {
      const g = read(f);
      expect(g).toMatch(/Not an omission:?(\*\*)? internal mechanics/);
      expect(g).toContain('individual test names, cases or assertions');
      expect(g).toMatch(/one short clause/);
    }
    const d = read('reviewer-lens-d.md');
    expect(d).toContain('removed option or override');
    expect(d).toContain('It is not an inventory of the diff');
    // Lens d used to ask for every test file with what its tests assert.
    expect(d).not.toContain('named without what its new tests assert');
    expect(read('reviewer-brief.md')).toContain(
      'for test case names, or for internal mechanics',
    );
  });
  test('the reviewer guides require an added diff line for an added fact', () => {
    const { readFileSync } = require('node:fs');
    const { resolve } = require('node:path');
    for (const f of ['reviewer-lean.md', 'reviewer-lens-c.md', 'reviewer-lens-d.md'])
      expect(
        readFileSync(
          resolve(import.meta.dir, '../plugin/skills/tracetoon/references', f),
          'utf8',
        ),
      ).toMatch(/added \(`\+`\) diff line/);
  });
});
