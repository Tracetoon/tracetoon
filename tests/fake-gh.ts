// Stands in for the GitHub CLI in tests: logs each call and fakes the few
// commands Tracetoon uses.
import { appendFileSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { marked } from 'marked';

const args = process.argv.slice(2);
const log = process.env.FAKE_GH_LOG;
const bodyIdx = args.indexOf('--body-file');
const body = bodyIdx >= 0 ? readFileSync(args[bodyIdx + 1]!, 'utf8') : undefined;
if (log) appendFileSync(log, JSON.stringify({ args, body }) + '\n');

// gh --attach rewrites Markdown image/link destinations, not HTML img tags.
// Model that transport boundary so publication tests observe the posted body.
let postedBody = body;
const attachment = args.indexOf('--attach');
if (body !== undefined && attachment >= 0) {
  const file = args[attachment + 1]!;
  const url = 'https://github.com/user-attachments/assets/fake-comic';
  let replaced = false;
  marked.walkTokens(marked.lexer(body), (token) => {
    if (token.type !== 'image' && token.type !== 'link') return;
    if (resolve(decodeURIComponent(token.href)) !== resolve(file)) return;
    const destination = token.raw.includes(`(<${token.href}>)`) ? `<${token.href}>` : token.href;
    postedBody = postedBody!.replace(token.raw, token.raw.replace(destination, url));
    replaced = true;
  });
  if (!replaced) postedBody += `\n\n![comic](${url})\n`;
}

const [a, b] = args;
if (a === 'pr' && b === 'create') {
  const state = process.env.FAKE_GH_STATE;
  if (state) {
    const arg = (name: string) => args[args.indexOf(name) + 1];
    writeFileSync(
      state,
      JSON.stringify([
        {
          number: 7,
          url: 'https://github.com/acme/demo/pull/7',
          headRefName: arg('--head'),
          baseRefName: arg('--base'),
          body: postedBody,
        },
      ]),
    );
    if (process.env.FAKE_GH_FAIL_CREATE_ONCE) {
      process.stderr.write('Simulated connection lost after PR creation.');
      process.exit(1);
    }
  }
  process.stdout.write('https://github.com/acme/demo/pull/7\n');
  process.exit(0);
}
if (a === 'pr' && b === 'edit' && process.env.FAKE_GH_STATE) {
  const state = process.env.FAKE_GH_STATE;
  const prs = JSON.parse(readFileSync(state, 'utf8'));
  prs[0].body = postedBody;
  writeFileSync(state, JSON.stringify(prs));
  process.exit(0);
}
if (a === 'pr' && b === 'view') {
  // Opt in (FAKE_GH_VIEW_STATE=1): `pr view <branch>` finds the PR the state file holds,
  // as GitHub does once a PR exists. Off by default, so discovery finds none.
  const stateFile = process.env.FAKE_GH_STATE;
  if (process.env.FAKE_GH_VIEW_STATE && stateFile && existsSync(stateFile) && !/^\d+$/.test(args[2] ?? '')) {
    const head = (args[2] ?? '').replace(/^[^:]+:/, '');
    const found = (JSON.parse(readFileSync(stateFile, 'utf8')) as any[]).find((p) => p.headRefName === head);
    if (found) {
      process.stdout.write(JSON.stringify({ title: 'Greet by name', state: 'OPEN', ...found }));
      process.exit(0);
    }
  }
  if (/^\d+$/.test(args[2] ?? '') && args[args.indexOf('--json') + 1] === 'url') {
    process.stdout.write(`https://github.com/acme/demo/pull/${args[2]}\n`);
    process.exit(0);
  }
  process.exit(1); // no existing PR for discovery
}
// Merged PRs for `tracetoon release prs` (FAKE_GH_MERGED_PRS, a JSON list).
if (a === 'pr' && b === 'list' && args.includes('merged') && process.env.FAKE_GH_MERGED_PRS) {
  process.stdout.write(process.env.FAKE_GH_MERGED_PRS);
  process.exit(0);
}
// `api repos/<o>/<r>/commits/<sha>/pulls`: FAKE_GH_COMMIT_PULLS maps a sha to REST rows.
if (a === 'api' && /^repos\/[^/]+\/[^/]+\/commits\/[0-9a-f]+\/pulls$/.test(b ?? '')) {
  const sha = b!.split('/')[4]!;
  const map = JSON.parse(process.env.FAKE_GH_COMMIT_PULLS ?? '{}') as Record<string, unknown>;
  process.stdout.write(JSON.stringify(map[sha] ?? []));
  process.exit(0);
}
if (a === 'pr' && b === 'list') {
  const state = process.env.FAKE_GH_STATE;
  process.stdout.write(
    state && existsSync(state)
      ? readFileSync(state, 'utf8')
      : (process.env.FAKE_GH_PRS ?? '[]'),
  );
  process.exit(0);
}
if (a === 'repo' && b === 'view' && args.some((x) => x.includes('viewerPermission'))) {
  process.stdout.write(
    JSON.stringify({
      nameWithOwner: 'acme/demo',
      viewerPermission: process.env.FAKE_GH_PERMISSION ?? 'WRITE',
    }),
  );
  process.exit(0);
}
if (a === 'repo' && b === 'view' && args.includes('nameWithOwner')) {
  process.stdout.write(`${process.env.FAKE_GH_REPO ?? 'acme/demo'}\n`);
  process.exit(0);
}
if (a === 'repo' && b === 'view') {
  process.stdout.write(`${process.env.FAKE_GH_VISIBILITY ?? 'PUBLIC'}\n`);
  process.exit(0);
}
if (a === 'api' && b === 'user') {
  process.stdout.write('octo-tester\n');
  process.exit(0);
}
if (a === '--version') {
  process.stdout.write(`gh version ${process.env.FAKE_GH_VERSION ?? '2.99.0'} (fake)\n`);
  process.exit(0);
}
process.exit(0);
