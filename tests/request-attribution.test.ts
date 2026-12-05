import { describe, expect, test } from 'bun:test';
import { applyBrief, type BriefParts } from '../src/graph/briefRender.ts';
import { markGoal } from '../src/graph/queries.ts';

/**
 * Modeled on PR #267: the drafter credited a drafting-reference change to the
 * turn asking to "also update my tracetoon" (S6). S6 only asked to update the
 * local install; its turn had touched the file, but the PR's edits and commit
 * came from S14's turn.
 */
const SHA = '6600b1525cd8';
const brief = (extra: { s6Kind?: string } = {}): BriefParts => ({
  unchecked: [],
  sections: [
    {
      title: 'changes',
      columns: ['change', 'where', 'requests'],
      rows: [
        {
          change: 'CH1',
          where: ['src/github/reviewPointer.ts (ownLinkUrl)'],
          requests: [
            'S6 (typed before the commit that made it)',
            'S14 (typed before the commit that made it)',
          ],
        },
        {
          change: 'CH4',
          where: ['plugin/skills/tracetoon/references/drafting.md'],
          requests: ['S6 (its turn edited these files)'],
        },
      ],
    },
    {
      title: 'process',
      columns: ['ref', 'kind', 'fact', 'cites'],
      rows: [
        {
          ref: 'PR1',
          kind: 'session',
          fact: `Claude Code session, made commits (${SHA}); turns that produced this PR's edits or commits: S14.`,
          cites: [SHA],
        },
      ],
    },
    {
      title: 'requests',
      columns: ['ref', 'kind', 'text', 'truncated'],
      rows: [
        {
          ref: 'S6',
          kind: extra.s6Kind ?? 'user request',
          text: 'also update my tracetoon, may require building from source if its been a while',
          truncated: null,
        },
        {
          ref: 'S7',
          kind: 'user request',
          text: 'did our pr always have a "where to start" section? or was this added with this feature?',
          truncated: null,
        },
        {
          ref: 'S14',
          kind: 'goal; user request',
          text: 'do pr a but investigate and research the right approach from a security standpoint and user ease',
          truncated: null,
        },
      ],
    },
    {
      title: 'commitMessages',
      columns: ['ref', 'text', 'implementedBy'],
      rows: [
        {
          ref: `${SHA}#2`,
          text: 'The exemption is by provenance, not by pattern.',
          implementedBy: [],
        },
      ],
    },
  ],
});

const requestFlagsOf = (body: string, b = brief()) =>
  applyBrief(body, b).flags.filter((f) =>
    /request|text of|credits a change/.test(f.problem),
  );

describe('quoted requests match the cited S tag', () => {
  test('a quote of the cited request passes', () => {
    const flags = requestFlagsOf(
      'The goal of this PR, in the words of the request: "investigate and research the right approach from a security standpoint and user ease" [S14].',
    );
    expect(flags).toEqual([]);
  });

  test('case, curly quotes and spacing do not count', () => {
    const flags = requestFlagsOf(
      'The user asked to “Investigate  and research the right approach” [S14].',
    );
    expect(flags).toEqual([]);
  });

  test('a quote from a different request is flagged with the request that said it', () => {
    const flags = requestFlagsOf(
      'The exemption came out of the request to "also update my tracetoon" [S14].',
    );
    expect(flags).toHaveLength(1);
    expect(flags[0]!.severity).toBe('fix');
    expect(flags[0]!.problem).toContain('is the text of S6, not of S14');
  });

  test('a quote no request said is flagged', () => {
    const flags = requestFlagsOf(
      'The user asked to "exempt generated links from the scan" [S14].',
    );
    expect(flags).toHaveLength(1);
    expect(flags[0]!.problem).toContain('is not in the text of S14');
  });

  test('a paraphrase without quotes is not flagged', () => {
    const flags = requestFlagsOf(
      'The request was to research the safest and simplest approach before changing the scan [S14].',
    );
    expect(flags).toEqual([]);
  });

  test('a quoted label or commit sentence beside a request tag is not a request quote', () => {
    const flags = requestFlagsOf(
      [
        'Once the "Where to start" line resolves to real symbols, render links it [CH1, S14].',
        `The commit message says the exemption is "by provenance, not by pattern" [commit:${SHA}#2, S14].`,
      ].join('\n\n'),
    );
    expect(flags).toEqual([]);
  });

  test('a quote of a clipped request is not judged on the missing part', () => {
    const b = brief();
    const s14 = b.sections.find((s) => s.title === 'requests')!.rows[2]!;
    s14.text = 'do pr a but investigate…';
    s14.truncated = true;
    const flags = requestFlagsOf(
      'The user asked to "research the right approach from a security standpoint" [S14].',
      b,
    );
    expect(flags).toEqual([]);
  });
});

describe('a request is credited only with what its turn produced', () => {
  test('PR #267: the reference change credited to "also update my tracetoon" is flagged', () => {
    // The drafter's first wording, as reviewed.
    const flags = requestFlagsOf(
      'The drafting reference in each plugin package now says the writer names symbols, never URLs; that reference change came from the turn asking to "also update my tracetoon" [S6].',
      brief({ s6Kind: 'goal; user request' }),
    );
    expect(flags).toHaveLength(1);
    expect(flags[0]!.severity).toBe('fix');
    expect(flags[0]!.problem).toContain('credits a change to S6');
    expect(flags[0]!.problem).toContain('S14');
    expect(flags[0]!.problem).toContain('also update my tracetoon');
  });

  test("PR #267: the maintainer's rewording passes", () => {
    const flags = requestFlagsOf(
      'The false positive surfaced once the request to "also update my tracetoon" installed a build that writes these links [S6].',
    );
    expect(flags).toEqual([]);
  });

  test('crediting the turn that produced the edits passes', () => {
    const flags = requestFlagsOf(
      'The exemption was added at the user\'s request to "investigate and research the right approach" [CH1, S14].',
    );
    expect(flags).toEqual([]);
  });

  test('with no recorded producing turns nothing is judged', () => {
    const b = brief();
    b.sections = b.sections.filter((s) => s.title !== 'process');
    const flags = requestFlagsOf(
      'That reference change came from the turn asking to "also update my tracetoon" [S6].',
      b,
    );
    expect(flags).toEqual([]);
  });
});

describe('goal selection', () => {
  test('PR #267: the turn that made the commit is the goal, not a request linked only weakly', () => {
    const requests: Record<string, unknown>[] = [
      { ref: 'S6', kind: 'user request', text: 'also update my tracetoon' },
      { ref: 'S14', kind: 'user request', text: 'do pr a but investigate' },
    ];
    const before = (s: string) => `${s} (typed before the commit that made it)`;
    const changes = [
      { change: 'CH1', requests: [before('S6'), before('S14')] },
      { change: 'CH2', requests: [before('S6'), before('S14')] },
      { change: 'CH3', requests: ['S14 (its turn edited these files)'] },
      { change: 'CH4', requests: ['S6 (its turn edited these files)'] },
      { change: 'CH5', requests: ['S6 (its turn edited these files)'] },
    ];
    markGoal(requests, [], changes, new Set(['S14']));
    expect(requests.map((r) => r.kind)).toEqual(['user request', 'goal; user request']);
  });

  test('surviving edits outrank a turn that only touched the files', () => {
    const requests: Record<string, unknown>[] = [
      { ref: 'S1', kind: 'user request', text: 'a' },
      { ref: 'S2', kind: 'user request', text: 'b' },
    ];
    markGoal(
      requests,
      [],
      [
        { change: 'CH1', requests: ['S1'] },
        { change: 'CH2', requests: ['S2 (its turn edited these files)'] },
        { change: 'CH3', requests: ['S2 (its turn edited these files)'] },
      ],
    );
    expect(requests.map((r) => r.kind)).toEqual(['goal; user request', 'user request']);
  });
});
