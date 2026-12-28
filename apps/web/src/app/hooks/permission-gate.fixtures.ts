import { ACCESS_AREAS, type MeCustomers, type Permission } from '@/lib/access';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { toGlobalId } from '@/lib/relay-id';
import type { CustomerLimit } from './use-customer-limit';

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

/**
 * {@link rolesOff}, but for the permissions in `denied`: a person whose role lacks them. The test fills the set before
 * it renders, and empties it after:
 *
 * ```ts
 * const denied = vi.hoisted(() => new Set<string>());
 * vi.mock('@/app/hooks/use-permission-gate', async () =>
 *   (await import('@/app/hooks/permission-gate.fixtures')).allowedBut(denied));
 * ```
 */
export function allowedBut(denied: ReadonlySet<string>) {
  const gate = (permission: Permission) => (denied.has(permission) ? ('denied' as const) : ('allowed' as const));
  const all = rolesOff();
  return {
    ...all,
    usePermissionGate: gate,
    usePermissionLookup: () => gate,
    useFeatureWithView: (feature: FeatureFlagGate, permission: Permission) =>
      denied.has(permission) ? ('off' as const) : feature,
    usePermissionRequirement: (permission: Permission) =>
      denied.has(permission) ? { met: false, reason: `Needs ${permission}` } : all.usePermissionRequirement(),
  };
}

/** The signed-in person of `sessionOf`; `me: null` is `/me` not read yet. */
export interface TestPerson {
  me: { permissions: string[]; role?: { id: string }; customers?: MeCustomers } | null;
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

/**
 * `/me` of a person limited to these customers (raw `organizationId`s), who may otherwise do everything. They are
 * limited only while `roles` and `roles-customer-scope` are on in the flags store.
 */
export function limitedTo(...organizationIds: string[]): NonNullable<TestPerson['me']> {
  const items = organizationIds.map(id => ({ id: toGlobalId('Organization', id), name: `Customer ${id}` }));
  return { ...everythingBut(), customers: { all: false, items } };
}

/**
 * `use-customer-limit`, whose real hook needs the session query: nobody is limited to some customers, today's UI,
 * unless the test hands over a `limit` of its own and changes it.
 */
export function customersOf(person: { limit: CustomerLimit } = { limit: 'every' }) {
  return { useCustomerLimit: () => person.limit, customerIdsOf: () => null, useOwnCustomerIds: () => null };
}
