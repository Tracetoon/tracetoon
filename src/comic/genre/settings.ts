/**
 * Where a comic happens, assigned by the host. Authors left to choose put most
 * comics at a counter, archive or dispatch desk, and the joke drifted into
 * office parody (isekai round 19). A genre with settings gives each comic one,
 * never one of the last few comics' settings; `place` must be a spot in it,
 * and a genre's office-parody words fail the check.
 */
import type { CompiledSetting, Engine } from './engine.ts';
import { unit } from './random.ts';
import type { SettingOffer } from './types.ts';

export function settingById(engine: Engine | undefined, id: string): CompiledSetting | undefined {
  return engine?.settings.find((s) => s.id === id);
}

/** This comic's setting, by seed, never one of the last few comics' (newest first) nor one in `exclude`. */
export function settingPick(engine: Engine, seed: string, recent: (string | undefined)[] = [], exclude: string[] = []): CompiledSetting {
  const skip = new Set([...recent.slice(0, engine.cooldowns.settings).filter(Boolean), ...exclude]);
  const pool = engine.settings.filter((s) => !skip.has(s.id));
  const from = pool.length ? pool : engine.settings;
  return from[Math.floor(unit(`${engine.ns}-setting\0${seed}`) * from.length)]!;
}

export const settingOffer = (s: CompiledSetting): SettingOffer => ({ id: s.id, label: s.label, examples: s.examples });
