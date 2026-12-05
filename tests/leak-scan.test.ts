import { describe, expect, test } from 'bun:test';
import { scanComment } from '@showtail/agent-traces/share/comment';
import { scanPrText } from '../src/commands/publish.ts';
import { diffAnchor, type ReviewLink } from '../src/github/reviewPointer.ts';

// The link GitHub stored for an earlier comic upload (from PR #155's body).
const ATTACHMENT =
  '![comic](https://github.com/user-attachments/assets/29ce935f-3968-44ec-8d30-42725ffc1fe9)';

describe('leak scan of PR text', () => {
  test("GitHub's attachment links are not taken for secrets", () => {
    // The opaque-token filter alone flags the UUID; that is what blocked updates.
    expect(scanComment(ATTACHMENT).length).toBeGreaterThan(0);
    expect(scanPrText(ATTACHMENT)).toEqual([]);
    expect(
      scanPrText(`Intro\n\n${ATTACHMENT}\n\n${ATTACHMENT.replace('29ce', '30df')}\n`),
    ).toEqual([]);
  });

  test('a secret beside an attachment link is still found', () => {
    expect(
      scanPrText(`${ATTACHMENT}\nConfig: api_key = sk-live-abcdefghijklmnop1234567890\n`)
        .length,
    ).toBeGreaterThan(0);
  });

  test('only the exact attachment shape is set aside', () => {
    // Anything appended to the UUID, or another host, is scanned as before.
    const longer = ATTACHMENT.replace(
      '42725ffc1fe9',
      '42725ffc1fe9Zk3j9QpL2xV8nM4tR7wY1',
    );
    expect(scanPrText(longer).length).toBeGreaterThan(0);
    const other = ATTACHMENT.replace('github.com', 'example.com');
    expect(scanPrText(other)).toEqual(scanComment(other));
  });
});

// The links that blocked every PR: `render` put them on the "Where to start"
// line itself (PR #265), and the opaque-token filter flagged the commit id and
// the diff anchor.
describe('leak scan of the review links Tracetoon generated', () => {
  const REPO = 'Tracetoon/tracetoon';
  const SHA = '70a13b3731b4ee4ed18cc9c62e383eb66e3810d3';
  const PATH = 'src/util/sqlite.ts';
  const BLOB = `https://github.com/${REPO}/blob/${SHA}/${PATH}#L61-L85`;
  const DIFF = `https://github.com/${REPO}/pull/265/files#${diffAnchor(PATH)}`;
  const blob: ReviewLink = {
    kind: 'blob',
    url: BLOB,
    repo: REPO,
    revision: SHA,
    path: PATH,
    lines: { start: 61, end: 85 },
  };
  const diff: ReviewLink = {
    kind: 'diff',
    url: DIFF,
    repo: REPO,
    prNumber: 265,
    path: PATH,
  };
  const generated = [blob, diff];
  const line = (b: string, d: string) =>
    `Where to start: [\`openStore\`](${b}) in [\`${PATH}\`](${d}).`;

  test('the exact generated permalink and diff link scan clean', () => {
    expect(DIFF).toBe(
      'https://github.com/Tracetoon/tracetoon/pull/265/files#diff-58eb862f277b6b4cf528abe9dd470f76aef00bea096a497872d06bf134f63e38',
    );
    expect(scanPrText(line(BLOB, DIFF), { generated })).toEqual([]);
  });

  test('the same URLs are still flagged when not handed over as generated', () => {
    // No pattern allowlist: provenance alone sets them aside.
    expect(scanPrText(line(BLOB, DIFF)).length).toBeGreaterThan(0);
    expect(scanPrText(line(BLOB, DIFF), { generated: [] }).length).toBeGreaterThan(0);
  });

  test('a lookalike of a generated link is scanned as before', () => {
    const otherSha = SHA.replace('70a13b', '81b24c');
    const notTheAnchor = `https://github.com/${REPO}/pull/265/files#diff-9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08`;
    for (const [b, d] of [
      [BLOB.replace(REPO, 'evil/tracetoon'), DIFF.replace(REPO, 'evil/tracetoon')],
      [BLOB.replace(SHA, otherSha), DIFF],
      [BLOB, notTheAnchor],
      [`${BLOB}Zk3j9QpL2xV8nM4tR7wY1`, DIFF],
      [BLOB, `${DIFF}Zk3j9QpL2xV8nM4tR7wY1`],
    ] as const) {
      const text = line(b, d);
      expect(scanPrText(text, { generated }).length).toBeGreaterThan(0);
    }
  });

  test('an entry whose parts do not rebuild its URL is not set aside', () => {
    // A 64-hex anchor that is not the SHA-256 of the linked path, even if the
    // entry claims it is.
    const forged = `https://github.com/${REPO}/pull/265/files#diff-2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae`;
    expect(
      scanPrText(line(BLOB, forged), {
        generated: [blob, { ...diff, url: forged }],
      }).length,
    ).toBeGreaterThan(0);
    const otherBlob = BLOB.replace(SHA, SHA.replace('70a13b', '81b24c'));
    expect(
      scanPrText(line(otherBlob, DIFF), {
        generated: [{ ...blob, url: otherBlob }, diff],
      }).length,
    ).toBeGreaterThan(0);
  });

  test('a secret right beside a generated link is still found', () => {
    expect(
      scanPrText(`${line(BLOB, DIFF)} api_key = sk-live-abcdefghijklmnop1234567890`, {
        generated,
      }).length,
    ).toBeGreaterThan(0);
    expect(
      scanPrText(`[\`openStore\`](${BLOB})Zk3j9QpL2xV8nM4tR7wY1aB6cD0eF`, { generated })
        .length,
    ).toBeGreaterThan(0);
  });

  test('a 64-hex secret the writer put after a diff link prefix is found', () => {
    const secret = 'e3b98a4da31a127d4bde6e43033f66ba274cab0eb7eb1c70ec41402bf6273dd8';
    expect(
      scanPrText(
        `${line(BLOB, DIFF)}\nSee https://github.com/${REPO}/pull/265/files#diff-${secret}`,
        { generated },
      ).length,
    ).toBeGreaterThan(0);
  });
});
