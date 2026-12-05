/**
 * `tracetoon comic check | art | render`: turn the agent's comic.json into a
 * finished comic page. Art comes from an image model the user agreed to, or
 * from the host agent's own image tool (files it saved to art/). With neither,
 * there is no comic. Each comic stands alone: its characters and style are
 * its own.
 */
import { RELEASE_FILE } from '../release/evidence.ts';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { git } from '../util/exec.ts';
import {
  contributionPolicy,
  loadGuidance,
  researchPacket,
} from '../contribution/guidance.ts';
import { detectAiPolicy, type AiPolicy } from '../github/repoContext.ts';
import {
  composePage,
  pageWithFooter,
  type Layout,
  type PanelImage,
} from '../comic/compose.ts';
import { FORMATS, formatById } from '../comic/formats.ts';
import { freshStyles, styleById } from '../comic/styles.ts';
import { genreById, genreKey, type Genre, type GenreOption } from '../comic/genres.ts';
import { genreCatalog } from '../comic/genre/load.ts';
import {
  artPrompt,
  generateImages,
  imageMime,
  pagePrompt,
  PROVIDERS,
  providerAvailable,
  providerInfo,
  type ProviderId,
  type Reference,
} from '../comic/providers.ts';
import { svgToPng } from '../comic/raster.ts';
import { clearComicStatus, writeComicStatus } from '../comic/status.ts';
export {
  clearComicStatus,
  readComicStatus,
  writeComicStatus,
  type ComicStatus,
} from '../comic/status.ts';
import { routeStatuses, setupAdvice, usable } from '../comic/routes.ts';
import {
  anchorOutsideEvidence,
  checkScript,
  errors,
  pageText,
  type CheckOpts,
  type ScriptProblem,
} from '../comic/script.ts';
import {
  PALETTES,
  type ComicScript,
  type ComicSummary,
  type Palette,
} from '../comic/types.ts';
import {
  artFingerprint,
  artMatches,
  comicSummary,
  frameAspect,
  pageAspect,
} from '../comic/composition.ts';
import { loadConfig, setUserConfig } from '../config.ts';
import { prTruth } from '../git/pr.ts';
import { findRun, readJson, readText, writeJson, type Run } from '../run.ts';
import { emit, UserError, type OutOpts } from './output.ts';
import {
  archiveCandidate,
  comicLoopCmd,
  comicLoopImportCmd,
  contractOk,
  noteRender,
  repairReference,
  type ImportOpts,
  type LoopOpts,
} from './comicLoop.ts';

const EXT_MIME: Record<string, PanelImage['mime']> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

interface Loaded {
  run: Run;
  root: string;
  script: ComicScript;
  /** Built-in genres plus the user's and the repo's genre files. */
  genres: Genre[];
}

/** What a comic must be about: the digest, the diff and, in a release run, the PRs it ships. */
const EVIDENCE_FILES = ['digest.json', 'changes.patch', RELEASE_FILE];

/** What the script check needs beyond the script: pinned style, recent styles. */
function checkOptsFor(run: Run, root: string): CheckOpts {
  const config = loadConfig(root);
  const ctx = readJson<{
    comic?: { recentStyles?: string[]; recentComics?: ComicSummary[]; genreOptions?: GenreOption[] };
  }>(run, 'context.json');
  const evidence = EVIDENCE_FILES.map((f) => readText(run, f)).filter(
    (t): t is string => !!t,
  );
  return {
    pinnedStyle: config.style && config.style !== 'auto' ? config.style : undefined,
    pinnedGenre: config.genre && config.genre !== 'auto' ? config.genre : undefined,
    recentStyles: ctx?.comic?.recentStyles ?? [],
    recentComics: ctx?.comic?.recentComics ?? [],
    genres: genreCatalog(root),
    ...(ctx?.comic?.genreOptions ? { genreOptions: ctx.comic.genreOptions } : {}),
    ...(evidence.length ? { evidenceText: evidence.join('\n') } : {}),
  };
}

function describe(problems: ScriptProblem[]): string {
  return problems
    .map(
      (p) => `  ${p.severity === 'warning' ? 'warning: ' : ''}${p.where}: ${p.problem}`,
    )
    .join('\n');
}

/**
 * A comic is made for the pull request being opened, from its evidence: the run
 * needs a digest, the PR's diff and a context. Without them there is no change to
 * draw, and `comic art` would be a general image generator.
 */
function requirePrEvidence(run: Run): void {
  const missing = [
    !readJson(run, 'digest.json') && 'digest.json',
    !readText(run, 'changes.patch')?.trim() && "changes.patch (the PR's diff)",
    !readJson(run, 'context.json') && 'context.json',
  ].filter(Boolean);
  if (missing.length)
    throw new UserError(
      `A comic is made for a pull request, from that PR's evidence, and this run has no ${missing.join(', ')}. Run tracetoon digest and tracetoon context on the branch you are opening a PR for, then try again.`,
      1,
      { code: 'NO_PR_EVIDENCE', fix: 'tracetoon digest, then tracetoon context' },
    );
}

/** The digest and diff the comic must be about. */
function evidenceOf(run: Run): string {
  return EVIDENCE_FILES.map((f) => readText(run, f))
    .filter((t): t is string => !!t)
    .join('\n');
}

function load(cwd: string, runId?: string): Loaded {
  let truth = prTruth(cwd, { noGh: true });
  const run = findRun(truth.stateDir, runId);
  requirePrEvidence(run);
  const context = readJson<{
    base?: string;
    aiPolicy?: AiPolicy;
    contribution?: { offline: boolean };
  }>(run, 'context.json');
  if (context?.base && context.base !== truth.base)
    truth = prTruth(cwd, { noGh: true, base: context.base });
  const { request } = researchPacket(truth, context?.contribution?.offline ?? false);
  const guidance = loadGuidance(run, truth.toplevel, request);
  const policy = contributionPolicy(
    context?.aiPolicy ?? detectAiPolicy(truth.toplevel),
    guidance,
  ).policy;
  const mode = loadConfig(truth.toplevel).comic;
  if (mode === 'off')
    throw new UserError('Comics are off (tracetoon config set comic allowed|always).');
  if (mode === 'allowed' && policy.media === 'prohibited')
    throw new UserError(
      `This repository's rules forbid images in PRs${policy.mediaSource ? ` (${policy.mediaSource.file}:${policy.mediaSource.line})` : ''}. Skip the comic for this PR, or set tracetoon config set comic always.`,
    );
  const script = readJson<ComicScript>(run, 'comic.json');
  if (!script)
    throw new UserError(
      `Write the comic script to ${join(run.dir, 'comic.json')} first.`,
    );
  const problems = errors(checkScript(script, checkOptsFor(run, truth.toplevel)));
  if (problems.length)
    throw new UserError(`comic.json has problems:\n${describe(problems)}`);
  return { run, root: truth.toplevel, script, genres: genreCatalog(truth.toplevel) };
}

/**
 * Record why this PR has no comic, when one was expected: the user declined
 * it, or drawing kept failing. Publish shows the reason instead of refusing
 * an unexplained missing comic. Drawing one later clears it.
 */
export function comicSkipCmd(
  cwd: string,
  opts: OutOpts & { run?: string; reason?: string; mcp?: boolean; by?: string },
): void {
  const reason = opts.reason?.trim();
  if (!reason)
    throw new UserError(
      'Say why there is no comic, in the user\'s terms: --reason "the user declined it" --by user.',
    );
  if (opts.by !== undefined && opts.by !== 'user' && opts.by !== 'agent')
    throw new UserError('--by is "user" (the user declined the comic) or "agent".', 2, {
      code: 'USAGE',
      fix: 'tracetoon comic skip --reason "<why>" --by user|agent',
    });
  const truth = prTruth(cwd, { noGh: true });
  const run = findRun(truth.stateDir, opts.run);
  writeComicStatus(run, {
    state: 'skipped',
    // Only a skip the user asked for is the user's; otherwise it was the agent's call.
    by: opts.mcp ? 'mcp' : opts.by === 'user' ? 'user' : 'agent',
    detail: reason,
  });
  emit(
    opts,
    { run: run.id, comic: 'skipped', reason },
    () => `Recorded: no comic on this PR (${reason}). Render again, then publish.`,
  );
}

export interface ComicCheckOpts extends OutOpts {
  run?: string;
  /** A comic.json outside any run (a comic author's packet output, comicbench). */
  file?: string;
  /** With --file: a packet's context.json (recent comics, offered genres, pinned genre or style). */
  context?: string;
  /** With --file: the brief or diff, to notice anchor terms the PR never mentions. */
  evidence?: string[];
}

/** Check options for a comic.json outside a run: from the packet's files, if given. */
function fileCheckOpts(cwd: string, opts: ComicCheckOpts): CheckOpts {
  const read = (path: string) => {
    if (!existsSync(path)) throw new UserError(`No such file: ${path}`);
    return readFileSync(path, 'utf8');
  };
  const ctx = opts.context
    ? (JSON.parse(read(resolve(cwd, opts.context))) as {
        recentComics?: ComicSummary[];
        recentStyles?: string[];
        pinnedStyle?: string;
        pinnedGenre?: string;
        genreOptions?: CheckOpts['genreOptions'];
      })
    : {};
  const evidence = (opts.evidence ?? []).map((f) => read(resolve(cwd, f)));
  const top = git(cwd, ['rev-parse', '--show-toplevel']);
  return {
    recentComics: ctx.recentComics ?? [],
    recentStyles: ctx.recentStyles ?? [],
    ...(ctx.pinnedStyle ? { pinnedStyle: ctx.pinnedStyle } : {}),
    ...(ctx.pinnedGenre ? { pinnedGenre: ctx.pinnedGenre } : {}),
    genres: genreCatalog(top.ok ? top.stdout.trim() : undefined),
    // The genres offered for this comic, with any cast, setting and style offers, so the
    // assigned style, layout, setting and cast are checked as they are inside a run.
    ...(ctx.genreOptions ? { genreOptions: ctx.genreOptions } : {}),
    ...(evidence.length ? { evidenceText: evidence.join('\n') } : {}),
  };
}

export function comicCheckCmd(cwd: string, opts: ComicCheckOpts): void {
  let script: unknown;
  let checkOpts: CheckOpts;
  if (opts.file) {
    if (opts.run) throw new UserError('Use --file or --run, not both.', 2, { code: 'USAGE' });
    const path = resolve(cwd, opts.file);
    if (!existsSync(path)) throw new UserError(`No such file: ${path}`);
    try {
      script = JSON.parse(readFileSync(path, 'utf8'));
    } catch (e) {
      throw new UserError(`${path} is not JSON: ${(e as Error).message}`);
    }
    checkOpts = fileCheckOpts(cwd, opts);
  } else {
    if (opts.context || opts.evidence?.length)
      throw new UserError('--context and --evidence go with --file.', 2, { code: 'USAGE' });
    const truth = prTruth(cwd, { noGh: true });
    const run = findRun(truth.stateDir, opts.run);
    script = readJson<unknown>(run, 'comic.json');
    if (script === undefined)
      throw new UserError(
        `Write the comic script to ${join(run.dir, 'comic.json')} first.`,
      );
    checkOpts = checkOptsFor(run, truth.toplevel);
  }
  const problems = checkScript(script, checkOpts);
  const blocking = errors(problems);
  emit(opts, { ok: blocking.length === 0, problems }, () =>
    [
      problems.length ? describe(problems).replace(/^ {2}/gm, '') : '',
      blocking.length ? '' : 'comic.json looks good.',
    ]
      .filter(Boolean)
      .join('\n'),
  );
  if (blocking.length) process.exitCode = 1;
}

/** An existing panel image in art/, made by the host agent or an earlier run. */
function existingPanel(
  run: Run,
  i: number,
): { path: string; mime: PanelImage['mime'] } | undefined {
  for (const [ext, mime] of Object.entries(EXT_MIME)) {
    const p = join(run.dir, 'art', `panel-${i + 1}.${ext}`);
    if (existsSync(p)) return { path: p, mime };
  }
  return undefined;
}

export interface ArtOpts extends OutOpts {
  run?: string;
  provider?: 'auto' | ProviderId;
  consent?: boolean;
  force?: boolean;
  /** `model`: the image model letters the page (default); `overlay`: Tracetoon draws bubbles. */
  lettering?: 'model' | 'overlay';
  /** Edit the current page with this one instruction instead of drawing from scratch. */
  repair?: string;
}

/** Exit code when no approved image route can draw the comic. */
export const NO_ARTIST_EXIT = 5;

/** The approved image route to use, if there is one. */
function chooseProvider(
  want: string | undefined,
  consented: string[],
): ProviderId | undefined {
  if (want === 'builtin')
    throw new UserError(
      `The built-in artist was removed. Use ${PROVIDERS.join(', ')}, or skip the comic.`,
    );
  if (want && want !== 'auto' && !PROVIDERS.includes(want as ProviderId))
    throw new UserError(`Unknown provider "${want}". Use auto, ${PROVIDERS.join(', ')}.`);
  if (want && want !== 'auto') return want as ProviderId;
  return PROVIDERS.find((id) => providerAvailable(id) && consented.includes(id));
}

/** Why there's no art, and what the user can do instead. */
function noArtist(root: string, run: Run): UserError {
  const routes = routeStatuses(root);
  const ready = routes.filter(usable);
  const broken = routes.filter((r) => r.available && !usable(r));
  writeComicStatus(run, {
    state: 'no-route',
    detail: ready.length
      ? 'no image route approved (tracetoon images --approve <route>)'
      : broken.length
        ? `the image route can't draw yet (${broken[0]!.id}: see tracetoon images)`
        : 'no image route set up (tracetoon images)',
  });
  const options = [
    ...(ready.length
      ? [
          `approve an image route: ${ready
            .map(
              (p) =>
                `${p.id} (sends comic scenes and character descriptions to ${p.sendsTo}; ${p.cost})`,
            )
            .join(
              '; ',
            )}. After the user agrees, run: tracetoon comic art --provider ${ready[0]!.id} --consent`,
        ]
      : []),
    ...broken.map((r) => `fix ${r.id}: ${r.detail}`),
    ...(ready.length || broken.length ? [] : [`set up an image route: ${setupAdvice()}`]),
    'draw it with your own image tool: `tracetoon comic prompts` prints the prompts and where to save the images; then run `tracetoon comic render`',
    'or skip the comic: the PR is published without one',
  ];
  return new UserError(
    `No approved image route to draw the comic. Options:\n${options.map((o) => `  - ${o}`).join('\n')}`,
    NO_ARTIST_EXIT,
    {
      code: 'NO_IMAGE_ROUTE',
      fix: 'Offer the options above, or skip the comic',
      retryable: false,
      humanRequired: true,
    },
  );
}

export async function comicArtCmd(cwd: string, opts: ArtOpts): Promise<void> {
  const loaded = load(cwd, opts.run);
  const { run, root, genres } = loaded;
  let { script } = loaded;
  const outside = anchorOutsideEvidence(script, evidenceOf(run));
  if (outside)
    throw new UserError(
      `None of the comic's anchor terms (${outside.map((t) => `"${t}"`).join(', ')}) appear in this PR's digest or diff, so this comic isn't about this change. Use the names the change actually uses in the script's anchor, then run comic art again.`,
      1,
      { code: 'COMIC_NOT_ABOUT_THIS_PR', fix: 'edit comic.json anchor.terms, then tracetoon comic art' },
    );
  let config = loadConfig(root);
  const provider = chooseProvider(opts.provider, config.imageConsent);
  if (provider) {
    const info = providerInfo(provider);
    if (!info.available || info.ready === 'not ready')
      throw new UserError(`${info.label} can't draw: ${info.detail}.`);
    if (!config.imageConsent.includes(provider)) {
      if (!opts.consent) {
        throw new UserError(
          `Making the comic art with ${info.label} sends the comic's scenes, text and character descriptions (never code or log text) to ${info.sendsTo}. Ask the user once, then re-run with --consent.`,
          4,
          {
            code: 'CONSENT_REQUIRED',
            fix: `Ask the user; after they agree: tracetoon comic art --provider ${provider} --consent`,
            retryable: false,
            humanRequired: true,
          },
        );
      }
      config = setUserConfig(
        'imageConsent',
        [...config.imageConsent, provider].join(','),
      );
    }
  }
  mkdirSync(join(run.dir, 'art'), { recursive: true });
  const lettering = opts.lettering ?? 'model';
  const fingerprint = artFingerprint(script, lettering);
  acceptRequestedArt(run, script);
  const manifest = readJson<{ fingerprint?: string }>(run, 'art/manifest.json');
  if (
    manifest &&
    (manifest.fingerprint
      ? !artMatches(manifest.fingerprint, script, lettering)
      : !!script.composition)
  ) {
    clearPage(run);
    clearPanels(run);
    // Retries may reuse panels already drawn for this request, even when a
    // provider fails before the final manifest is written.
    writeJson(run, 'art/manifest.json', {
      fingerprint,
      lettering,
      mode: lettering === 'model' ? 'page' : 'panels',
      provider: provider ?? 'existing',
      panels: [],
    });
  } else if (manifest?.fingerprint && manifest.fingerprint !== fingerprint) {
    // Art drawn by an earlier build: adopt it under today's fingerprint.
    writeJson(run, 'art/manifest.json', { ...manifest, fingerprint });
  }
  const results: { panel: number; file: string; source: string }[] = [];
  const repairRef = opts.repair ? repairReference(run) : undefined;
  if (opts.repair && (lettering !== 'model' || !provider || !repairRef))
    throw new UserError(
      'A repair edits an archived whole page with the approved image route: render the comic first, and use model lettering.',
    );

  // A page drawn whole, lettering included: by an image model, or already saved
  // by the host agent's own image tool. Overlay lettering uses panels instead.
  if (lettering === 'model') {
    const have = existingPage(run);
    if (have && !opts.force && !opts.repair) {
      results.push({ panel: 0, file: have.path, source: 'existing' });
    } else if (provider) {
      try {
        noteRender(run);
        results.push(
          await makePage(
            run,
            script,
            genres,
            provider,
            repairRef && { data: repairRef.data, instruction: opts.repair! },
          ),
        );
        clearPanels(run);
      } catch (e) {
        writeComicStatus(run, { state: 'failed', detail: (e as Error).message });
        throw new UserError(
          `${providerInfo(provider).label} could not draw the page (${(e as Error).message}). Try again with --force, another --provider, or --lettering overlay; if it keeps failing, skip the comic.`,
        );
      }
    } else {
      throw noArtist(root, run);
    }
    finish('page', 'model');
    return;
  }

  // Panel mode: text-free panels, bubbles added by `comic render`.
  clearPage(run);
  const todo = script.panels
    .map((panel, i) => ({ panel, i, have: existingPanel(run, i) }))
    .filter((p) => opts.force || !p.have);
  for (const [i] of script.panels.entries()) {
    const have = existingPanel(run, i);
    if (have && !todo.some((t) => t.i === i))
      results.push({ panel: i + 1, file: have.path, source: 'existing' });
  }
  if (todo.length) {
    if (!provider) throw noArtist(root, run);
    try {
      noteRender(run);
      await makePanels(run, script, genres, provider, todo, results);
    } catch (e) {
      // Panels already drawn are kept; a retry draws only the missing ones.
      const missing = todo.filter((t) => !results.some((r) => r.panel === t.i + 1));
      writeComicStatus(run, { state: 'failed', detail: (e as Error).message });
      throw new UserError(
        `${providerInfo(provider).label} could not draw panel${missing.length === 1 ? '' : 's'} ${missing.map((t) => t.i + 1).join(', ')} (${(e as Error).message}). Run \`tracetoon comic art\` again to draw the missing ones, or try another --provider; if it keeps failing, skip the comic.`,
      );
    }
  }
  finish('panels', 'overlay');

  function finish(mode: 'page' | 'panels', lettering: 'model' | 'overlay'): void {
    results.sort((a, b) => a.panel - b.panel);
    const summary = {
      provider: provider ?? 'existing',
      mode,
      lettering,
      fingerprint,
      panels: results,
    };
    writeJson(run, 'art/manifest.json', summary);
    clearComicStatus(run);
    emit(opts, summary, () =>
      results
        .map((r) =>
          r.panel === 0
            ? `page: ${r.source} -> ${r.file}`
            : `panel ${r.panel}: ${r.source} -> ${r.file}`,
        )
        .join('\n'),
    );
  }
}

/** The whole-page image, if one was drawn (by a provider or the host agent). */
function existingPage(run: Run): { path: string; mime: PanelImage['mime'] } | undefined {
  for (const ext of ['png', 'jpg', 'jpeg', 'webp']) {
    const p = join(run.dir, 'art', `page.${ext}`);
    if (existsSync(p)) return { path: p, mime: EXT_MIME[ext]! };
  }
  return undefined;
}

function clearPage(run: Run): void {
  for (const ext of ['png', 'jpg', 'jpeg', 'webp'])
    rmSync(join(run.dir, 'art', `page.${ext}`), { force: true });
}

function clearPanels(run: Run): void {
  for (let i = 1; i <= 6; i++)
    for (const ext of Object.keys(EXT_MIME))
      rmSync(join(run.dir, 'art', `panel-${i}.${ext}`), { force: true });
}

const extOf = (data: Uint8Array) =>
  imageMime(data) === 'image/jpeg'
    ? 'jpg'
    : imageMime(data) === 'image/webp'
      ? 'webp'
      : 'png';

/** Draw the whole page, lettering included. */
async function makePage(
  run: Run,
  script: ComicScript,
  genres: Genre[],
  id: ProviderId,
  repair?: { data: Uint8Array; instruction: string },
): Promise<{ panel: number; file: string; source: string }> {
  const aspect = pageAspect(script);
  const prompt = repair
    ? `${pagePrompt(script, genres)}\n\nRevise the attached comic page rather than drawing a new one. Change only this: ${repair.instruction}. Keep every character, panel, layout, color and word that this change does not mention exactly as it is.`
    : pagePrompt(script, genres);
  const refs: Reference[] = repair
    ? [
        {
          mime: imageMime(repair.data),
          data: repair.data,
          label: 'the current comic page to revise',
        },
      ]
    : [];
  const [img] = await generateImages(id, [{ prompt, refs, aspect }]);
  clearPage(run);
  const file = join(run.dir, 'art', `page.${extOf(img!)}`);
  writeFileSync(file, img!);
  return { panel: 0, file, source: id };
}

async function makePanels(
  run: Run,
  script: ComicScript,
  genres: Genre[],
  id: ProviderId,
  todo: { panel: ComicScript['panels'][number]; i: number }[],
  results: { panel: number; file: string; source: string }[],
): Promise<void> {
  const save = (i: number, data: Uint8Array) => {
    const file = join(run.dir, 'art', `panel-${i + 1}.${extOf(data)}`);
    writeFileSync(file, data);
    results.push({ panel: i + 1, file, source: id });
  };
  if (id === 'codex' || id === 'antigravity') {
    // One agent session draws every panel, so they match each other.
    const images = await generateImages(
      id,
      todo.map((t) => ({
        prompt: artPrompt(t.panel, t.i, script, genres),
        refs: [],
        aspect: frameAspect(script, t.i),
      })),
    );
    todo.forEach((t, k) => save(t.i, images[k]!));
    return;
  }
  // APIs: one call per panel; the first panel drawn anchors the look of the rest.
  let anchor: Reference | undefined;
  for (const t of todo) {
    const [img] = await generateImages(id, [
      {
        prompt: artPrompt(t.panel, t.i, script, genres),
        refs: anchor ? [anchor] : [],
        aspect: frameAspect(script, t.i),
      },
    ]);
    save(t.i, img!);
    anchor ??= {
      mime: imageMime(img!),
      data: img!,
      label: 'the first panel of this comic (match its characters and style)',
    };
  }
}

/** Prompts for the host agent's own image tool (Codex image_gen, Antigravity). */
export function comicPromptsCmd(
  cwd: string,
  opts: OutOpts & { run?: string; lettering?: 'model' | 'overlay' },
): void {
  const { run, script, genres } = load(cwd, opts.run);
  const prompts =
    (opts.lettering ?? 'model') === 'model'
      ? [
          {
            panel: 0,
            saveTo: join(run.dir, 'art', 'page.png'),
            prompt: pagePrompt(script, genres),
          },
        ]
      : script.panels.map((p, i) => ({
          panel: i + 1,
          saveTo: join(run.dir, 'art', `panel-${i + 1}.png`),
          prompt: artPrompt(p, i, script, genres),
        }));
  // Keep the old cache untrusted until every requested image has actually
  // changed. Merely printing new prompts must not bless an earlier drawing.
  const lettering = opts.lettering ?? 'model';
  writeJson(run, 'art/request.json', {
    fingerprint: artFingerprint(script, lettering),
    lettering,
    before: artHashes(run, script, lettering),
  });
  emit(opts, { prompts, text: pageText(script) }, () =>
    prompts
      .map((p) =>
        p.panel === 0
          ? `Whole page -> ${p.saveTo}\n${p.prompt}`
          : `Panel ${p.panel} -> ${p.saveTo}\n${p.prompt}`,
      )
      .join('\n\n'),
  );
}

function artHashes(
  run: Run,
  script: ComicScript,
  lettering: 'model' | 'overlay',
): (string | null)[] {
  const files =
    lettering === 'model'
      ? [existingPage(run)]
      : script.panels.map((_, i) => existingPanel(run, i));
  return files.map((file) =>
    file ? createHash('sha256').update(readFileSync(file.path)).digest('hex') : null,
  );
}

/** Adopt host-tool images only when all requested files are new since prompts. */
function acceptRequestedArt(run: Run, script: ComicScript): void {
  const request = readJson<{
    fingerprint: string;
    lettering: 'model' | 'overlay';
    before: (string | null)[];
  }>(run, 'art/request.json');
  if (
    !request ||
    !['model', 'overlay'].includes(request.lettering) ||
    !artMatches(request.fingerprint, script, request.lettering)
  )
    return;
  const current = artHashes(run, script, request.lettering);
  if (
    !Array.isArray(request.before) ||
    current.length !== request.before.length ||
    current.some((hash, i) => !hash || hash === request.before[i])
  )
    return;
  writeJson(run, 'art/manifest.json', {
    provider: 'host',
    mode: request.lettering === 'model' ? 'page' : 'panels',
    lettering: request.lettering,
    fingerprint: artFingerprint(script, request.lettering),
  });
  rmSync(join(run.dir, 'art/request.json'), { force: true });
}

export async function comicRenderCmd(
  cwd: string,
  opts: OutOpts & { run?: string },
): Promise<void> {
  const { run, root, script } = load(cwd, opts.run);
  acceptRequestedArt(run, script);
  const manifest = readJson<{ mode?: string; fingerprint?: string }>(
    run,
    'art/manifest.json',
  );
  const page = manifest?.mode !== 'panels' ? existingPage(run) : undefined;
  const lettering = page ? 'model' : 'overlay';
  const fingerprint = artFingerprint(script, lettering);
  if (
    manifest &&
    (manifest.fingerprint
      ? !artMatches(manifest.fingerprint, script, lettering)
      : !!script.composition)
  )
    throw new UserError(
      'The art belongs to an earlier script or composition. Run tracetoon comic art --force, or use comic prompts and save fresh host-tool images before rendering.',
    );
  if (manifest?.fingerprint && manifest.fingerprint !== fingerprint)
    // Art drawn by an earlier build: adopt it under today's fingerprint.
    writeJson(run, 'art/manifest.json', { ...manifest, fingerprint });
  // The "made with Tracetoon" footer: on unless the user or repo turned it off.
  const credit = loadConfig(root).comicCredit !== false;
  let svg: string;
  if (page) {
    svg = pageWithFooter({ mime: page.mime, data: readFileSync(page.path) }, undefined, {
      credit,
    });
  } else {
    const found = script.panels.map((_, i) => existingPanel(run, i));
    const missing = found.flatMap((f, i) => (f ? [] : [i + 1]));
    if (missing.length) {
      const what =
        missing.length === found.length
          ? 'this comic'
          : `panel${missing.length === 1 ? '' : 's'} ${missing.join(', ')}`;
      throw new UserError(
        `No art for ${what}. Run \`tracetoon comic art\`, or save the images that \`tracetoon comic prompts\` lists, or skip the comic.`,
      );
    }
    const images: PanelImage[] = found.map((f) => ({
      mime: f!.mime,
      data: readFileSync(f!.path),
    }));
    const layout = readJson<Layout>(run, 'layout.json');
    svg = composePage(script, images, layout, { credit });
  }
  mkdirSync(join(run.dir, 'out'), { recursive: true });
  const svgPath = join(run.dir, 'out', 'comic.svg');
  writeFileSync(svgPath, svg, 'utf8');
  let pngPath: string | undefined;
  let warning: string | undefined;
  rmSync(join(run.dir, 'out', 'comic.png'), { force: true });
  try {
    let png = await svgToPng(svg, 1600);
    if (png.length > 9_500_000) png = await svgToPng(svg, 1200); // GitHub's 10 MB limit
    pngPath = join(run.dir, 'out', 'comic.png');
    writeFileSync(pngPath, png);
  } catch (e) {
    warning = `Could not make a PNG (${(e as Error).message}); the SVG will be used.`;
  }
  writeJson(run, 'out/manifest.json', { fingerprint, lettering });
  const candidate = pngPath
    ? archiveCandidate(run, script, contractOk(script))
    : undefined;
  // The image model lettered the page: the agent checks every word against this list.
  const proofread = page ? pageText(script) : undefined;
  emit(
    opts,
    {
      svg: svgPath,
      png: pngPath ?? null,
      mode: page ? 'page' : 'panels',
      proofread,
      warning,
      candidate: candidate ?? null,
      next: candidate ? `tracetoon comic loop --run ${run.id}` : null,
    },
    () =>
      [
        `Comic: ${pngPath ?? svgPath}`,
        proofread
          ? `Proofread: look at the image and check each of these is lettered exactly (if not, run \`tracetoon comic art --force\`; after two tries, \`--lettering overlay\`):\n${proofread.map((t) => `  - ${t}`).join('\n')}`
          : '',
        warning,
        candidate
          ? `Archived as ${candidate}. Next: tracetoon comic loop --run ${run.id} (fresh AI readers judge the image; the loop keeps the better version).`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
  );
}

export interface RerollOpts extends OutOpts {
  run?: string;
  style?: string;
  format?: string;
  palette?: string;
}

/**
 * Keep the story, change the look: a style idea not used lately (or the style
 * given, in any words), then redraw with the approved provider.
 */
export async function comicRerollCmd(cwd: string, opts: RerollOpts): Promise<void> {
  const { run, root, script, genres } = load(cwd, opts.run);
  const check = checkOptsFor(run, root);
  if (check.pinnedStyle && opts.style && opts.style !== check.pinnedStyle)
    throw new UserError(
      `This repo pins the style "${check.pinnedStyle}" (config style).`,
    );
  // A genre that assigns its style (an era's look, or one house style) has nothing to reroll to.
  const assigned = check.genreOptions?.find((g) => genreKey(g.id, genres) === genreKey(script.genre ?? '', genres))?.assignedStyle;
  if (assigned && !check.pinnedStyle && (!opts.style || opts.style.trim() !== assigned))
    throw new UserError(
      `This comic's genre assigns the style "${assigned}"; there is nothing to reroll to. Redraw it with tracetoon comic draw instead.`,
    );
  let style = opts.style?.trim();
  if (!style) {
    if (check.pinnedStyle)
      throw new UserError(
        `This repo pins the style "${check.pinnedStyle}"; there is nothing to reroll to.`,
      );
    // Any other comic preset, preferring ones that suit the genre; reusing a
    // recent style is fine.
    const pool = freshStyles([], script.style);
    const suited = genreById(script.genre, genres)?.styles ?? [];
    const fits = pool.filter((s) => suited.includes(s.id));
    const from = fits.length ? fits : pool;
    style = from[Math.floor(Math.random() * from.length)]!.id;
  }
  const next: ComicScript = { ...script, style };
  if (style !== script.style) {
    const family = comicSummary({ ...next, styleFamily: undefined }).styleFamily;
    if (family) next.styleFamily = family;
    else delete next.styleFamily;
  }
  if (opts.format) {
    const format = formatById(opts.format);
    if (!format)
      throw new UserError(
        `Unknown format "${opts.format}". Use one of: ${FORMATS.map((f) => f.id).join(', ')}`,
      );
    if (
      script.panels.length < format.panels[0] ||
      script.panels.length > format.panels[1]
    )
      throw new UserError(
        `${format.name} needs ${format.panels[0]}–${format.panels[1]} panels. Have the drafter rewrite the story before changing to this format.`,
      );
    next.format = opts.format;
    if (opts.format !== script.format) {
      if (opts.format === 'custom')
        throw new UserError(
          'Write the custom composition in comic.json before rerolling it.',
        );
      const family = {
        strip: 'sequence',
        'tiered-strip': 'tiered',
        'manga-page': 'asymmetric',
        webtoon: 'vertical',
        '4koma': 'vertical',
        'before-after': 'comparison',
        splash: script.panels.length === 1 ? 'single' : 'hero-inset',
        'mission-briefing': 'hero-inset',
        'movie-poster': 'single',
        'manual-page': 'vertical',
        'newspaper-sunday': 'asymmetric',
        'trading-card': 'single',
      } as const;
      next.composition = {
        family: family[opts.format as keyof typeof family],
        title: { mode: script.composition?.title.mode ?? 'heading' },
      };
      delete next.layout;
      delete next.aspect;
    }
  }
  const idea = styleById(style);
  if (opts.palette) {
    if (!PALETTES.includes(opts.palette as Palette))
      throw new UserError(
        `Unknown palette "${opts.palette}". Use one of: ${PALETTES.join(', ')}`,
      );
    next.palette = opts.palette as Palette;
  } else if (idea && (!next.palette || !idea.palettes.includes(next.palette))) {
    next.palette = idea.palettes[0];
  } else if (!idea) {
    delete next.palette;
  }
  const problems = errors(checkScript(next, { ...check, recentStyles: [] }));
  if (problems.length)
    throw new UserError(`The rerolled comic has problems:\n${describe(problems)}`);
  writeJson(run, 'comic.json', next);
  const manifest = readJson<{ lettering?: 'model' | 'overlay' }>(
    run,
    'art/manifest.json',
  );
  await comicArtCmd(cwd, {
    ...opts,
    run: run.id,
    force: true,
    lettering: manifest?.lettering,
  });
}

/** The comic file to publish, if one was rendered. */
export function renderedComic(
  run: Run,
): { path: string; mime: string; data: Buffer } | undefined {
  if (!['comic.png', 'comic.svg'].some((name) => existsSync(join(run.dir, 'out', name))))
    return undefined;
  const script = readJson<ComicScript>(run, 'comic.json');
  const output = readJson<{ fingerprint?: string; lettering: 'model' | 'overlay' }>(
    run,
    'out/manifest.json',
  );
  if (
    script &&
    (output || script.composition) &&
    (!output || !artMatches(output.fingerprint, script, output.lettering))
  )
    throw new UserError(
      'The rendered comic is stale for this script or composition. Draw and render the current comic before rendering the PR.',
    );
  for (const [name, mime] of [
    ['comic.png', 'image/png'],
    ['comic.svg', 'image/svg+xml'],
  ] as const) {
    const p = join(run.dir, 'out', name);
    if (existsSync(p)) return { path: p, mime, data: readFileSync(p) };
  }
  return undefined;
}

export async function comicLoopRunCmd(cwd: string, opts: LoopOpts): Promise<void> {
  const { run } = load(cwd, opts.run);
  await comicLoopCmd(run, opts);
}

export function comicLoopImportRunCmd(cwd: string, opts: ImportOpts): void {
  const { run } = load(cwd, opts.run);
  comicLoopImportCmd(run, opts);
}
