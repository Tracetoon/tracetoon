import { describe, expect, test } from 'bun:test';
import { linkReviewPointer } from '../src/github/reviewPointer.ts';

const SHA = 'e4be467e691a8c4894a98c03e6234e2ea666e6f0';
const BODY =
  '**Where to start:** `genreOption` in `src/comic/genre/option.ts`, which picks the era style for the lead and builds the trope offer.';
const source = `${Array.from({ length: 35 }, (_, i) => `// ${i + 1}`).join('\n')}\nexport function genreOption() {}`;

describe('Where to start source links', () => {
  test('links PR #250 style pointers to the verified repository, submitted commit, file and line', () => {
    expect(
      linkReviewPointer(BODY, {
        repo: 'Tracetoon/tracetoon',
        revision: SHA,
        root: '/repo',
        readBlob: (_root, revision, path) =>
          revision === SHA && path === 'src/comic/genre/option.ts' ? source : undefined,
      }),
    ).toBe(
      '**Where to start:** [`genreOption`](https://github.com/Tracetoon/tracetoon/blob/e4be467e691a8c4894a98c03e6234e2ea666e6f0/src/comic/genre/option.ts#L36) in `src/comic/genre/option.ts`, which picks the era style for the lead and builds the trope offer.',
    );
  });

  test('uses the verified fork repository rather than a hard-coded upstream', () => {
    const rendered = linkReviewPointer(BODY, {
      repo: 'reviewer/tracetoon',
      revision: SHA,
      root: '/repo',
      readBlob: () => source,
    });
    expect(rendered).toContain('https://github.com/reviewer/tracetoon/blob/');
    expect(rendered).not.toContain('github.com/Tracetoon/tracetoon');
  });

  test.each<[string, () => string | undefined]>([
    ['no exact line', () => undefined],
    [
      'ambiguous definition',
      () => 'export function genreOption() {}\nconst genreOption = () => {};',
    ],
  ])('keeps a useful plain-text pointer when the location has %s', (_why, readBlob) => {
    expect(
      linkReviewPointer(BODY, {
        repo: 'Tracetoon/tracetoon',
        revision: SHA,
        root: '/repo',
        readBlob,
      }),
    ).toBe(BODY);
  });

  test('leaves a simple PR with no pointer unchanged', () => {
    const body = 'Fix the README typo.';
    expect(
      linkReviewPointer(body, {
        repo: 'Tracetoon/tracetoon',
        revision: SHA,
        root: '/repo',
        readBlob: () => source,
      }),
    ).toBe(body);
  });
});
