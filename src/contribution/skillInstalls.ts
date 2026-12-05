/**
 * The skill copies the installer put in each agent's folder. The installer
 * keeps only the runtime and its assets in its own home, so a runtime started
 * from there finds its skill (SKILL.md, references/) through these copies.
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { allSkillDirs } from '../integrations/registry.ts';
import { readLocal } from '../util/localJson.ts';
import { BUILD_INFO, TOOL_VERSION } from '../version.ts';

export interface SkillInstall {
  agent: string;
  dir: string;
  version: string | null;
  buildId: string | null;
  /** Same version and build as this runtime. */
  matchesRuntime: boolean;
}

/** Where the installer puts the skill for each agent. */
export function skillInstalls(
  home = homedir(),
  env: NodeJS.ProcessEnv = process.env,
): SkillInstall[] {
  const places = allSkillDirs(home, env).map((p) => ({ agent: p.label, dir: p.dir }));
  return places
    .filter((p) => existsSync(join(p.dir, 'SKILL.md')))
    .map((p) => {
      let version: string | null = null;
      try {
        version = readFileSync(join(p.dir, 'VERSION'), 'utf8').trim() || null;
      } catch {
        /* older installs have no VERSION file */
      }
      const buildId =
        readLocal<{ buildId: string }>(join(p.dir, 'build.json'))?.buildId ?? null;
      return {
        ...p,
        version,
        buildId,
        matchesRuntime: buildId === BUILD_INFO.buildId && version === TOOL_VERSION,
      };
    });
}
