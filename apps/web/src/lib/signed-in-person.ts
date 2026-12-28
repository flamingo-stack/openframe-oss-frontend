/** What the auth store knows of the signed-in person's name and role. */
interface SignedInPerson {
  id?: string;
  email?: string;
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string | null;
  roles?: readonly string[];
  roleName?: string | null;
}

/**
 * Whether the person's own first and last name were read. They come with the full profile, which a role without View
 * on Users and roles may not read (`mayReadOwnProfile`); a name cleared to `''` is read.
 */
export function isOwnNameRead(person: SignedInPerson | null | undefined): boolean {
  return person?.firstName != null || person?.lastName != null;
}

/**
 * The signed-in person's name; `''` without one, for the caller's own fallback (the email, "Account"). The first and
 * last name once they are read, else the `displayName` of `/me`. That one is the backend's stand-in for a person with
 * no name, the email's local part or the id, which is no name to show.
 */
export function signedInName(person: SignedInPerson | null | undefined): string {
  if (!person) return '';
  if (isOwnNameRead(person)) return `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim();
  const sent = person.displayName?.trim() ?? '';
  return sent === person.email?.split('@')[0] || sent === person.id ? '' : sent;
}

/**
 * The signed-in person's role as the UI names it: the one role they hold where the backend runs roles (RBAC), else the
 * legacy `roles`. Words only, never a gate (`usePermissionGate`).
 */
export function signedInRoles(person: SignedInPerson | null | undefined): readonly string[] {
  if (person?.roleName) return [person.roleName];
  return person?.roles ?? [];
}
