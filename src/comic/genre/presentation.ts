/**
 * How a non-human archetype is drawn, audited against its source characters
 * (presentation.json): the base body and the visible traits on it. Species
 * labels such as "lizardfolk" read as animal-headed creatures to an image
 * model, so the image prompt gets the base body and the traits, never the
 * label, and an avoid-list of what must not be added.
 */
import type { Engine } from './engine.ts';
import type { Presentation } from './types.ts';

export function presentationOf(engine: Engine | undefined, archetype: string | undefined): Presentation | undefined {
  return engine && archetype ? engine.presentation[archetype] : undefined;
}

/** The words the image prompt adds after a character's description, for bases that need them. */
export function bodyNote(engine: Engine | undefined, archetype: string | undefined): string | undefined {
  const p = presentationOf(engine, archetype);
  return p ? engine!.bases[p.base]?.bodyNote : undefined;
}

/** A species word in a description that would turn this archetype's body into a creature, if any. */
export function misleadingSpeciesWord(engine: Engine | undefined, archetype: string | undefined, description: string): string | undefined {
  const p = presentationOf(engine, archetype);
  if (!p || !engine!.bases[p.base]?.flagSpeciesWords) return undefined;
  return engine!.speciesWords.exec(description);
}
