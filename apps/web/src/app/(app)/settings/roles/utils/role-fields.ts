/** The name and description of a role: the backend's limits (`RoleService`), checked in the editor and the new role's form. */

export const ROLE_NAME_MAX = 60;
export const ROLE_DESCRIPTION_MAX = 500;

/** Also what the backend's `ROLE_NAME_TAKEN` says: someone took the name after the page was read. */
export const NAME_TAKEN = 'Another role has this name';

/** A name as the backend compares it: without the spaces around it, ignoring case. */
const compared = (name: string) => name.trim().toLowerCase();

/** What is wrong with a role's name; undefined when it may be saved. `otherNames`: every other role's, built-in too. */
export function nameProblem(name: string, otherNames: readonly string[]): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return 'Name the role';
  if (trimmed.length > ROLE_NAME_MAX) return `Use up to ${ROLE_NAME_MAX} characters`;
  if (otherNames.some(other => compared(other) === compared(name))) return NAME_TAKEN;
  return undefined;
}

export function descriptionProblem(description: string): string | undefined {
  return description.trim().length > ROLE_DESCRIPTION_MAX ? `Use up to ${ROLE_DESCRIPTION_MAX} characters` : undefined;
}

/** "Technician copy", "Technician copy 2": a name nobody has, within the limit. */
export function copyName(name: string, takenNames: readonly string[]): string {
  const taken = new Set(takenNames.map(compared));
  for (let copy = 1; ; copy += 1) {
    const suffix = copy === 1 ? ' copy' : ` copy ${copy}`;
    const candidate =
      name
        .trim()
        .slice(0, ROLE_NAME_MAX - suffix.length)
        .trimEnd() + suffix;
    if (!taken.has(compared(candidate))) return candidate;
  }
}
