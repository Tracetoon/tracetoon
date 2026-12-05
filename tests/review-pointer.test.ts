import { describe, expect, test } from 'bun:test';
import {
  declarationRange,
  diffAnchor,
  linkReviewPointer,
  linkReviewPointerWithLinks,
  type ReadBlob,
} from '../src/github/reviewPointer.ts';
import { scanPrText } from '../src/commands/publish.ts';

const SHA = 'e4be467e691a8c4894a98c03e6234e2ea666e6f0';
const BLOB = `https://github.com/Tracetoon/tracetoon/blob/${SHA}`;
const PULL = 'https://github.com/Tracetoon/tracetoon/pull/261/files';
const pad = (n: number) => Array.from({ length: n }, (_, i) => `// ${i + 1}`).join('\n');

const files: Record<string, string> = {
  'src/comic/genre/option.ts': `${pad(35)}\nexport function genreOption() {}`,
  // Declared once, called again in its own file.
  'src/commands/publish.ts': [
    "import { git } from '../util/exec.ts';", // 1
    '', // 2
    'export function renderCmd(', // 3
    '  cwd: string,', // 4
    '  opts: RenderOpts,', // 5
    '): Approval {', // 6
    '  const a = 1;', // 7
    '  return build(a);', // 8
    '}', // 9
    '', // 10
    'export function publishCmd(cwd: string) {', // 11
    '  const approval = renderCmd(cwd, {});', // 12
    '  renderCmd(cwd, {});', // 13
    '  return approval;', // 14
    '}', // 15
  ].join('\n'),
  'src/commands/comic.ts': [
    'export async function comicArtCmd(cwd: string) {', // 1
    '  requirePrEvidence(cwd);', // 2
    '}', // 3
    '', // 4
    'function requirePrEvidence(cwd: string): void {', // 5
    '  if (!cwd) throw new Error();', // 6
    '}', // 7
  ].join('\n'),
  'src/comic/script.ts':
    'export const anchorOutsideEvidence = (s: string) => s.trim();\n',
  'src/model.ts': [
    'export interface Approval {', // 1
    '  title: string;', // 2
    '}', // 3
    'export abstract class Renderer {', // 4
    '  render(): void {', // 5
    '    draw();', // 6
    '  }', // 7
    '}', // 8
    'export type Mode = "a" | "b";', // 9
  ].join('\n'),
  'plugins/claude/hooks/hooks.json': '{}\n',
};
const readBlob: ReadBlob = (_root, revision, path) =>
  revision === SHA ? files[path] : undefined;
const link = (
  body: string,
  extra: Partial<Parameters<typeof linkReviewPointer>[1]> = {},
) =>
  linkReviewPointer(body, {
    repo: 'Tracetoon/tracetoon',
    revision: SHA,
    root: '/repo',
    readBlob,
    ...extra,
  });

describe('Where to start source links', () => {
  test('links the bold PR #250 form to the declaration at the submitted commit', () => {
    expect(
      link(
        '**Where to start:** `genreOption` in `src/comic/genre/option.ts`, which picks the era style.',
      ),
    ).toBe(
      `**Where to start:** [\`genreOption\`](${BLOB}/src/comic/genre/option.ts#L36) in [\`src/comic/genre/option.ts\`](${BLOB}/src/comic/genre/option.ts), which picks the era style.`,
    );
  });

  test('a function also called in its own file still links, over its whole range', () => {
    expect(link('Where to start: `renderCmd` in `src/commands/publish.ts`.')).toBe(
      `Where to start: [\`renderCmd\`](${BLOB}/src/commands/publish.ts#L3-L9) in [\`src/commands/publish.ts\`](${BLOB}/src/commands/publish.ts).`,
    );
  });

  test('several symbols and two files on one line each pair with the next file', () => {
    const body =
      'Intro.\n\nWhere to start: `comicArtCmd` and `requirePrEvidence` in `src/commands/comic.ts`, then `anchorOutsideEvidence` in `src/comic/script.ts`.\n\nFeedback wanted: ok?';
    expect(link(body, { prNumber: 261 })).toBe(
      'Intro.\n\nWhere to start: ' +
        `[\`comicArtCmd\`](${BLOB}/src/commands/comic.ts#L1-L3) and ` +
        `[\`requirePrEvidence\`](${BLOB}/src/commands/comic.ts#L5-L7) in ` +
        `[\`src/commands/comic.ts\`](${PULL}#${diffAnchor('src/commands/comic.ts')}), then ` +
        `[\`anchorOutsideEvidence\`](${BLOB}/src/comic/script.ts#L1) in ` +
        `[\`src/comic/script.ts\`](${PULL}#${diffAnchor('src/comic/script.ts')}).\n\nFeedback wanted: ok?`,
    );
  });

  test('a file-only pointer links the file into the PR diff', () => {
    expect(
      link(
        'Where to start: the hook command in `plugins/claude/hooks/hooks.json`, which runs first.',
        { prNumber: 261 },
      ),
    ).toBe(
      `Where to start: the hook command in [\`plugins/claude/hooks/hooks.json\`](${PULL}#${diffAnchor('plugins/claude/hooks/hooks.json')}), which runs first.`,
    );
  });

  test("the diff anchor is GitHub's SHA-256 of the path", () => {
    expect(diffAnchor('.cursor-plugin/marketplace.json')).toBe(
      'diff-a263ab6ae05e81a58771314014778d674646a49d136629080cc6fc9caa07e10a',
    );
  });

  test('classes, interfaces and type aliases link to their declarations', () => {
    const src = files['src/model.ts']!;
    expect(declarationRange(src, 'Approval')).toEqual({ start: 1, end: 3 });
    expect(declarationRange(src, 'Renderer')).toEqual({ start: 4, end: 8 });
    expect(declarationRange(src, 'Mode')).toEqual({ start: 9, end: 9 });
    expect(declarationRange(src, 'render')).toEqual({ start: 5, end: 7 });
    expect(declarationRange(src, 'draw')).toBeUndefined();
    expect(link('Where to start: `Renderer` in `src/model.ts`.')).toContain(
      `[\`Renderer\`](${BLOB}/src/model.ts#L4-L8)`,
    );
  });

  test('Python and Go definitions are found; their calls are not', () => {
    expect(
      declarationRange('def parse(text):\n    return text\n\nparse("x")\n', 'parse'),
    ).toEqual({ start: 1, end: 2 });
    expect(
      declarationRange(
        'func (s *Server) Handle(w W) {\n\treturn\n}\nfunc main() {\n\ts.Handle(nil)\n}',
        'Handle',
      ),
    ).toEqual({ start: 1, end: 3 });
  });

  test('uses the verified fork repository rather than a hard-coded upstream', () => {
    const rendered = link('Where to start: `renderCmd` in `src/commands/publish.ts`.', {
      repo: 'reviewer/tracetoon',
      prNumber: 7,
    });
    expect(rendered).toContain(`https://github.com/reviewer/tracetoon/blob/${SHA}/`);
    expect(rendered).toContain(
      'https://github.com/reviewer/tracetoon/pull/7/files#diff-',
    );
    expect(rendered).not.toContain('github.com/Tracetoon/tracetoon');
  });

  test.each<[string, string, ReadBlob]>([
    [
      'two declarations',
      'Where to start: `genreOption` in `src/a.ts`.',
      () => 'export function genreOption() {}\nconst genreOption = () => {};',
    ],
    [
      'a missing file',
      'Where to start: `genreOption` in `src/missing.ts`.',
      () => undefined,
    ],
    ['no declaration', 'Where to start: `nowhere` in `src/a.ts`.', () => 'nowhere();'],
  ])('keeps the symbol plain when the location has %s', (_why, body, read) => {
    const out = link(body, { readBlob: read });
    const symbol = /`(\w+)`/.exec(body)![0];
    expect(out.startsWith(`Where to start: ${symbol} in `)).toBe(true);
  });

  test('a missing file stays plain text', () => {
    const body = 'Where to start: `renderCmd` in `src/gone.ts`.';
    expect(link(body)).toBe(body);
  });

  test('a fenced code block mentioning Where to start is untouched', () => {
    const body = [
      '```md',
      'Where to start: `renderCmd` in `src/commands/publish.ts`.',
      '```',
      '',
      'Where to start: `genreOption` in `src/comic/genre/option.ts`.',
    ].join('\n');
    const out = link(body);
    expect(out.split('\n').slice(0, 4)).toEqual(body.split('\n').slice(0, 4));
    expect(out).toContain(`[\`genreOption\`](${BLOB}/src/comic/genre/option.ts#L36)`);
  });

  test('only the Where to start line changes', () => {
    const body =
      'See `renderCmd` in `src/commands/publish.ts`.\n\nWhere to start: `renderCmd` in `src/commands/publish.ts`.';
    const out = link(body);
    expect(out.split('\n')[0]).toBe(body.split('\n')[0]);
    expect(out.split('\n')[2]).toContain('[`renderCmd`]');
  });

  test('re-rendering an already linked body changes nothing', () => {
    const once = link(
      'Where to start: `comicArtCmd` and `requirePrEvidence` in `src/commands/comic.ts`, then `anchorOutsideEvidence` in `src/comic/script.ts`.',
      { prNumber: 261 },
    );
    expect(link(once, { prNumber: 261 })).toBe(once);
    expect(link(once)).toBe(once);
  });

  test('without a verified repo or commit the body is unchanged', () => {
    const body = 'Where to start: `renderCmd` in `src/commands/publish.ts`.';
    expect(link(body, { repo: undefined })).toBe(body);
    expect(link(body, { repo: 'not a repo' })).toBe(body);
    expect(link(body, { revision: 'HEAD' })).toBe(body);
  });

  test('leaves a simple PR with no pointer unchanged', () => {
    expect(link('Fix the README typo.')).toBe('Fix the README typo.');
  });

  test('reports exactly the links it inserted, which then pass the leak scan', () => {
    const opts = { repo: 'Tracetoon/tracetoon', revision: SHA, root: '/repo', readBlob };
    const body =
      'Where to start: `comicArtCmd` and `missingFn` in `src/commands/comic.ts`, then `nowhere.ts`.';
    const withPr = linkReviewPointerWithLinks(body, { ...opts, prNumber: 261 });
    expect(withPr.body).toBe(link(body, { prNumber: 261 }));
    const diffUrl = `${PULL}#${diffAnchor('src/commands/comic.ts')}`;
    expect(withPr.links).toEqual([
      {
        kind: 'blob',
        url: `${BLOB}/src/commands/comic.ts#L1-L3`,
        repo: 'Tracetoon/tracetoon',
        revision: SHA,
        path: 'src/commands/comic.ts',
        lines: { start: 1, end: 3 },
      },
      {
        kind: 'diff',
        url: diffUrl,
        repo: 'Tracetoon/tracetoon',
        prNumber: 261,
        path: 'src/commands/comic.ts',
      },
    ]);
    for (const l of withPr.links) expect(withPr.body).toContain(`](${l.url})`);
    // Without them the permalink's commit id and the anchor read as tokens.
    expect(scanPrText(withPr.body).length).toBeGreaterThan(0);
    expect(scanPrText(withPr.body, { generated: withPr.links })).toEqual([]);

    const noPr = linkReviewPointerWithLinks(body, opts);
    expect(noPr.links.map((l) => l.url)).toEqual([
      `${BLOB}/src/commands/comic.ts#L1-L3`,
      `${BLOB}/src/commands/comic.ts`,
    ]);
    expect(scanPrText(noPr.body, { generated: noPr.links })).toEqual([]);
  });

  test('reports nothing for links already in the body or names left as plain text', () => {
    const opts = { repo: 'Tracetoon/tracetoon', revision: SHA, root: '/repo', readBlob };
    const once = link('Where to start: `renderCmd` in `src/commands/publish.ts`.');
    const again = linkReviewPointerWithLinks(once, opts);
    expect(again.body).toBe(once);
    expect(again.links).toEqual([]);
    // Already linked, so still scanned: the writer's (or an earlier render's) URLs.
    expect(scanPrText(again.body, { generated: again.links }).length).toBeGreaterThan(0);
    for (const body of [
      'Where to start: `missing` in `src/nope.ts`.',
      'Fix the README typo.',
    ])
      expect(linkReviewPointerWithLinks(body, opts).links).toEqual([]);
    expect(
      linkReviewPointerWithLinks(
        'Where to start: `renderCmd` in `src/commands/publish.ts`.',
        {
          ...opts,
          revision: 'HEAD',
        },
      ).links,
    ).toEqual([]);
  });
});
