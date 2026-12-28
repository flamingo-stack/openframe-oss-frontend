import type { Levels } from './level-rules';
import { levelInputs } from './role-draft';
import type { RoleRecord } from './role-record';

/** What a new role may start from: the roles the person may give, or nothing. */
export const START_FROM_NOTHING = 'NOTHING';
const PRESELECTED = 'TECHNICIAN';

/** Preselected: the role being copied, else Technician when it may be given. */
export function firstSource(sources: readonly RoleRecord[], copied: RoleRecord | null): string {
  if (copied) return copied.id;
  return sources.some(({ id }) => id === PRESELECTED) ? PRESELECTED : START_FROM_NOTHING;
}

/**
 * A new role with the levels of `source` as they are now. An area the editor does not draw is None there: nobody could
 * see that it was given. A copy of a custom role keeps that one's template, which only a built-in role can be.
 */
export function createInput(
  { name, description }: { name: string; description: string },
  source: RoleRecord | null,
  hiddenAreas: readonly string[],
) {
  const levels: Levels = Object.fromEntries(
    Object.entries(source?.levels ?? {}).filter(([area]) => !hiddenAreas.includes(area)),
  );
  return {
    name: name.trim(),
    description: description.trim() || null,
    template: source && (source.builtIn ? source.id : source.template),
    levels: levelInputs(levels),
  };
}
