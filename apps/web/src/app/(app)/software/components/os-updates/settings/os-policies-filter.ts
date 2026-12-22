import type { DataTableFilterOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type {
  osPoliciesTableQuery$data,
  osPoliciesTableQuery$variables,
} from '@/__generated__/osPoliciesTableQuery.graphql';
import { OsProductType } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import { productTypeLabel } from '../shared/os-update-presentation';

/** The Type funnel's value for a policy of no device type (`osProductType` null), which the TYPE column calls None, as the policy form does. */
export const NO_TYPE = 'NONE';

/** What the funnels' ticks ask the backend for; null = every policy. A type the URL made up is dropped. */
export function policyFilterInput(
  types: readonly string[],
  organizationIds: readonly string[],
): NonNullable<osPoliciesTableQuery$variables['filter']> | null {
  const osProductTypes = knownValues(OsProductType, types);
  const withoutOsProductType = types.includes(NO_TYPE);
  if (osProductTypes.length === 0 && !withoutOsProductType && organizationIds.length === 0) return null;
  return {
    ...(osProductTypes.length > 0 && { osProductTypes }),
    ...(withoutOsProductType && { withoutOsProductType }),
    ...(organizationIds.length > 0 && { organizationIds: [...organizationIds] }),
  };
}

/** The funnels' facets, as the backend counts them. */
export type PolicyFacets = osPoliciesTableQuery$data['osUpdatePolicyFilters'];

/** The Type column's `meta.filter` (design P1): the device types and None, as the TYPE column words them. */
export function policyTypeFunnel(facets: Pick<PolicyFacets, 'osProductTypes' | 'withoutOsProductTypeCount'> | null) {
  if (!facets) return { options: [] };
  const options: DataTableFilterOption[] = facets.osProductTypes.map(({ value, label, count }) => ({
    id: value,
    value,
    label: productTypeLabel(value) ?? label,
    count,
  }));
  return {
    options: [...options, { id: NO_TYPE, value: NO_TYPE, label: 'None', count: facets.withoutOsProductTypeCount }],
  };
}
