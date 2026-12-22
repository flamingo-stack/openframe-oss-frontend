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
    useHeldPermissions: () => 'all' as const,
    usePermissionRequirement: () => met,
    useAdminRoleGate: () => 'allowed' as const,
    useRemoteToolsAccess: () => 'open' as const,
    usePermissionOrAdminGate: () => 'allowed' as const,
  };
}
