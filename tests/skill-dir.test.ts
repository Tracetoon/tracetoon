import { afterEach, describe, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { skillDir } from '../src/contribution/skillSettings.ts';
import { comicSkillFiles } from '../src/commands/comicPacket.ts';
import { BUILD_INFO, TOOL_VERSION } from '../src/version.ts';
import { tempDir } from './helpers.ts';

const saved = process.env.TRACETOON_ASSETS;
afterEach(() => {
  if (saved === undefined) delete process.env.TRACETOON_ASSETS;
  else process.env.TRACETOON_ASSETS = saved;
});

/** The installer's home: bin/ and assets/ only, no SKILL.md. */
function installerHome(root: string): string {
  const assets = join(root, 'share', 'tracetoon', 'assets');
  mkdirSync(assets, { recursive: true });
  writeFileSync(join(assets, 'resvg.wasm'), '');
  process.env.TRACETOON_ASSETS = assets;
  return join(root, 'share', 'tracetoon');
}

function skillCopy(dir: string, version: string, buildId: string): void {
  mkdirSync(join(dir, 'references'), { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), '---\nname: tracetoon\n---\n');
  writeFileSync(join(dir, 'VERSION'), `${version}\n`);
  writeFileSync(join(dir, 'build.json'), JSON.stringify({ buildId }));
}

describe('skillDir', () => {
  test("an installer runtime uses an agent's copy of the same build", () => {
    const home = tempDir('tracetoon-home-');
    installerHome(home);
    const claude = join(home, '.claude', 'skills', 'tracetoon');
    skillCopy(claude, TOOL_VERSION, BUILD_INFO.buildId);
    const cartoon = join(home, '.claude', 'skills', 'tracetoon-draw-cartoon');
    mkdirSync(cartoon, { recursive: true });
    writeFileSync(join(cartoon, 'SKILL.md'), '---\nname: tracetoon-draw-cartoon\n---\n');
    expect(skillDir(home, {})).toBe(claude);
    expect(comicSkillFiles(skillDir(home, {}))).toEqual([join(cartoon, 'SKILL.md')]);
  });

  test('a copy from another build is not used', () => {
    const home = tempDir('tracetoon-home-');
    const beside = installerHome(home);
    skillCopy(join(home, '.claude', 'skills', 'tracetoon'), TOOL_VERSION, 'other-build');
    expect(skillDir(home, {})).toBe(beside);
  });

  test('a skill around the assets wins over installed copies', () => {
    const home = tempDir('tracetoon-home-');
    const beside = installerHome(home);
    writeFileSync(join(beside, 'SKILL.md'), '---\nname: tracetoon\n---\n');
    skillCopy(join(home, '.claude', 'skills', 'tracetoon'), TOOL_VERSION, BUILD_INFO.buildId);
    expect(skillDir(home, {})).toBe(beside);
  });
});
