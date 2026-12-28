import type { autoUpdateOffSectionQuery$data } from '@/__generated__/autoUpdateOffSectionQuery.graphql';

type JoinablePolicy = autoUpdateOffSectionQuery$data['osUpdatePolicies'][number];

/**
 * The policy "Turn On" adds a device to, as new devices join one: of the device's type, of its customer before one for
 * every customer. Null: no policy takes the device.
 */
export function policyToJoin(
  policies: readonly JoinablePolicy[],
  productType: string | null | undefined,
  organizationId: string | null,
): JoinablePolicy | null {
  if (!productType) return null;
  const ofType = policies.filter(policy => policy.osProductType === productType);
  const ofCustomer = organizationId
    ? ofType.find(policy => policy.organizationIds.includes(organizationId))
    : undefined;
  return ofCustomer ?? ofType.find(policy => policy.organizationIds.length === 0) ?? null;
}
