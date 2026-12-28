'use client';

import type { DeviceFilters } from '@flamingo-stack/openframe-frontend-core/components/features';
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { osPolicyPickerFacetsQuery as OsPolicyPickerFacetsQueryType } from '@/__generated__/osPolicyPickerFacetsQuery.graphql';
import { useDeviceFilters } from '@/app/(app)/devices/hooks/use-device-filters';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { EMPTY_DEVICE_FILTERS, toDeviceFilters } from '@/graphql/devices/device-facets-fields';

/**
 * The funnels' options of both halves, counted by the server over the devices each half lists. The user's own
 * narrowing is not sent: a funnel answered through its own pick would offer one option after the first click.
 */
const osPolicyPickerFacetsQuery = graphql`
  query osPolicyPickerFacetsQuery($policyId: ID!, $forPolicyId: ID, $stored: Boolean!) {
    osUpdatePolicyAssignableDeviceFilters(withDevicesOfOtherPolicies: true, policyId: $forPolicyId) {
      ...deviceFacetsFields_filters
    }
    osUpdatePolicy(id: $policyId) @include(if: $stored) {
      assignedDeviceFilters {
        ...deviceFacetsFields_filters
      }
    }
  }
`;

interface OsPolicyPickerFacetsProps {
  policyId: string | null;
  half: 'assigned' | 'available';
  children: (filterOptions: DeviceFilters) => ReactNode;
}

/** A failed read costs the funnels, not the lists: the boundary draws the same lists with no options. */
export function OsPolicyPickerFacets(props: OsPolicyPickerFacetsProps) {
  return (
    <ContentErrorBoundary
      label="DeviceFilters"
      resetKey={props.policyId ?? 'new'}
      fallback={() => props.children(EMPTY_DEVICE_FILTERS)}
    >
      <OsPolicyPickerFacetsRead {...props} />
    </ContentErrorBoundary>
  );
}

function OsPolicyPickerFacetsRead({ policyId, half, children }: OsPolicyPickerFacetsProps) {
  const data = useLazyLoadQuery<OsPolicyPickerFacetsQueryType>(
    osPolicyPickerFacetsQuery,
    { policyId: policyId ?? '', forPolicyId: policyId, stored: policyId !== null },
    { fetchPolicy: 'store-and-network', fetchKey: useRetryKey() },
  );
  // Tags from the fleet, as every scoped picker does until the scoped field carries them (`toDeviceFilters`).
  const fleet = useDeviceFilters();
  const facets =
    half === 'assigned' ? data.osUpdatePolicy?.assignedDeviceFilters : data.osUpdatePolicyAssignableDeviceFilters;
  return children(toDeviceFilters(facets, fleet.tagKeys));
}
