import { describe, expect, test } from 'bun:test';
import { applyBrief } from '../src/graph/briefRender.ts';

// A brief with one commit whose message reports a result (a validation row,
// as a result sentence becomes) and one ordinary change row.
const brief = {
  sections: [
    {
      title: 'changes',
      rows: [{ change: 'CH1', where: ['tests/graph.test.ts (spawn)'] }],
    },
    {
      title: 'commitMessages',
      rows: [
        { ref: 'abc1234', text: 'Bound each spawn in the graph tests' },
        { ref: 'abc1234#1', text: 'Each spawn now has a 60s limit.' },
      ],
    },
    {
      title: 'validation',
      rows: [
        {
          check: 'abc1234#2',
          kind: 'commit message',
          outcome: 'asserted',
          cmd: 'CI failed twice on the Windows shard before this change.',
        },
      ],
    },
  ],
} as any;

const check = (body: string) => applyBrief(body, brief);

describe("the author's words in commit messages", () => {
  test('an attributed result from a commit message passes', () => {
    const r = check(
      'The commit message reports that CI failed twice on the Windows shard before this change. [abc1234#2]',
    );
    expect(r.validationClaims).toEqual([]);
    expect(r.flags.filter((f) => f.severity === 'fix')).toEqual([]);
    expect(r.flags.filter((f) => f.sentence.includes('Windows'))).toEqual([]);
  });

  test('an unattributed one only asks to attribute it', () => {
    const r = check('CI failed twice on the Windows shard before this change. [abc1234#2]');
    expect(r.validationClaims).toEqual([]);
    expect(r.flags.map((f) => [f.severity, f.problem.slice(0, 40)])).toContainEqual([
      'check',
      'this result comes only from a commit mes',
    ]);
  });

  test('the same words cited to anything else still block', () => {
    const r = check('CI failed twice on the Windows shard before this change. [CH1]');
    expect(r.validationClaims).toEqual([
      'CI failed twice on the Windows shard before this change.',
    ]);
    // Unattributed, with any non-commit tag: still a run claim.
    const bare = check('CI failed twice on the Windows shard. [abc1234#2, CH1]');
    expect(bare.validationClaims.length).toBe(1);
  });

  test('an untagged result sentence still blocks', () => {
    const r = check('The tests passed on every platform after this change.');
    expect(r.validationClaims).toEqual(['The tests passed on every platform after this change.']);
    expect(r.untagged.length).toBe(1);
  });

  test('a PR reference only a commit message makes is a reminder, not a block', () => {
    const r = check('This closes the gap noted in PR #8. [abc1234#1]');
    expect(r.flags.map((f) => f.severity)).not.toContain('fix');
    expect(check('The commit message says this closes the gap noted in PR #8. [abc1234#1]').flags.filter((f) => f.problem.startsWith('only a commit'))).toEqual([]);
  });

  test('credited to the commit message, it passes even when other rows are cited too', () => {
    // #313: "The commit message says: \"… passes locally …\" [B7, commit:<sha>#6]" blocked
    // because B7 isn't a commit ref, though the sentence credits the commit message.
    const r = check(
      'The commit message reports that CI failed twice on the Windows shard before this change. [abc1234#2, CH1]',
    );
    expect(r.validationClaims).toEqual([]);
    expect(r.flags.filter((f) => f.sentence.includes('Windows'))).toEqual([]);
  });

  test('crediting the commit message without citing a commit is still a run claim', () => {
    const r = check('The commit message reports that CI failed twice on the Windows shard. [CH1]');
    expect(r.validationClaims.length).toBe(1);
  });
});
