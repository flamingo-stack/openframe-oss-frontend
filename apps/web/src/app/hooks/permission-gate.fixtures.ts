import { ACCESS_AREAS, type Permission } from '@/lib/access';

/**
 * `use-permission-gate` with roles off (RBAC), today's UI: every gate allows and nothing waits on `/me`. For a test over
 * a real page whose subject is not who may see it, which would otherwise need the session query:
 *
 * ```ts
 * vi.mock('@/app/hooks/use-permission-gate', async () => (await import('@/app/hooks/permission-gate.fixtures')).rolesOff());
 * ```
 *
 * A test about access mocks its own answers instead.
 */
export function rolesOff() {
  const met = { met: true, reason: '' };
  return {
    useRolesGate: () => 'off' as const,
    useCustomerScopeGate: () => 'off' as const,
    useAccessAnswered: () => true,
    usePermissionGate: () => 'allowed' as const,
    usePermissionLookup: () => () => 'allowed' as const,
    useFeatureWithView: <Gate>(feature: Gate) => feature,
    useHeldPermissions: () => 'all' as const,
    usePermissionRequirement: () => met,
    useAdminRoleGate: () => 'allowed' as const,
    useOwnRoleId: () => null,
    useRemoteToolsAccess: () => 'open' as const,
    usePermissionOrAdminGate: () => 'allowed' as const,
  };
}

/** The signed-in person of `sessionOf`; `me: null` is `/me` not read yet. */
export interface TestPerson {
  me: { permissions: string[]; role?: { id: string } } | null;
}

/**
 * The session of a person with roles on, for a test of who sees what over the real gates. The test sets `person.me`
 * before it renders, and the `roles` flag in the flags store:
 *
 * ```ts
 * const person = vi.hoisted((): TestPerson => ({ me: null }));
 * vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
 *   (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person));
 * ```
 */
export function sessionOf(person: TestPerson) {
  return {
    backendRunsRoles: () => true,
    useAuthSession: () => ({ isReady: person.me !== null, isAuthenticated: person.me !== null, me: person.me }),
  };
}

/** `/me` of a person who may do everything but what these guard. */
export function everythingBut(...denied: Permission[]): NonNullable<TestPerson['me']> {
  const every = ACCESS_AREAS.flatMap(area => [`${area}_VIEW`, `${area}_MANAGE`]);
  return { permissions: every.filter(permission => !(denied as string[]).includes(permission)) };
}
