'use client';

import {
  DEVICE_CONNECTIVITY,
  DEVICE_STATUS,
  type DeviceFilterInput,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { useQuery } from '@tanstack/react-query';
import { extractGraphQlData } from '@/app/(app)/tickets/utils/graphql';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { NO_ITEMS } from '@/app/components/shared';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { retryUnlessRefused } from '@/lib/access';
import { apiClient } from '@/lib/api-client';
import { queryState } from '@/lib/query-state';
import { fetchDeviceOrganizationCounts } from '../../devices/queries/devices-api';
import type { GraphQlResponse } from '../../devices/types/device.types';
import { dashboardQueryKeys } from '../utils/query-keys';

type OrganizationNode = {
  id: string;
  organizationId: string;
  name: string;
  websiteUrl?: string;
  image?: {
    imageUrl?: string;
    hash?: string;
  };
};

type OrganizationsResponse = {
  organizations: {
    edges: Array<{ node: OrganizationNode }>;
    pageInfo: { hasNextPage: boolean; endCursor?: string };
    filteredCount: number;
  };
};

export interface OrganizationOverviewRow {
  id: string;
  organizationId: string;
  name: string;
  websiteUrl: string;
  imageUrl: string | null;
  imageHash: string | null;
  total: number;
  active: number;
  inactive: number;
  activePct: number;
  inactivePct: number;
}

const GET_ORGANIZATIONS_QUERY = `
  query GetOrganizations($first: Int) {
    organizations(first: $first) {
      filteredCount
      edges {
        node {
          id
          organizationId
          name
          websiteUrl
          image {
            imageUrl
            hash
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

const NO_COUNTS: ReadonlyMap<string, number> = new Map();

/**
 * Device counts per organization, degrading to zeroes rather than failing.
 *
 * The section's subject is the customer list; the device columns are a detail of
 * it. A counter request that fails should leave those columns at 0, not collapse
 * the whole section into its "No Customers added yet" empty state.
 *
 * No `organizationIds` argument: the backend's organization facet excludes that
 * filter from its own WHERE clause, so the map already covers every organization
 * (see `fetchDeviceOrganizationCounts`). Passing the list narrowed nothing and
 * cost ~2.6KB of request body per call.
 */
async function organizationCountsFor(filter: DeviceFilterInput): Promise<ReadonlyMap<string, number>> {
  try {
    return await fetchDeviceOrganizationCounts(filter);
  } catch (error) {
    console.warn('Customer device counts fetch failed:', error);
    return NO_COUNTS;
  }
}

/**
 * Throws on failure, unlike the counter helper above — the distinction is
 * subject vs detail.
 *
 * Returning an empty result here made the queryFn RESOLVE, so react-query stored
 * `status: 'success'` with `error: null` and the section rendered its "No
 * Customers added yet" empty state — a tenant with customers told it has none.
 * Nothing retries a successful query, so that false answer then sat in the cache
 * until its `gcTime` (10 min) elapsed; observed still blank minutes after the
 * network came back, while every other tile on the page had recovered.
 *
 * Throwing puts the query in `error`, which is what the section's existing
 * `error` branch renders and what makes it eligible for a reconnect refetch.
 */
async function fetchOrganizations(): Promise<{
  organizations: OrganizationNode[];
  totalOrganizations: number;
}> {
  const orgsResponse = await apiClient.post<GraphQlResponse<OrganizationsResponse>>('/api/graphql', {
    query: GET_ORGANIZATIONS_QUERY,
    variables: { first: 100 },
  });

  // Customers that came with an error beside them are still listed; without them the error is the answer.
  const orgsData =
    (orgsResponse.ok ? orgsResponse.data?.data?.organizations : undefined) ??
    extractGraphQlData(orgsResponse).organizations;
  if (!orgsData) {
    throw new Error('Invalid organizations overview response structure');
  }

  return {
    organizations: orgsData.edges.map(edge => edge.node),
    totalOrganizations: orgsData.filteredCount || 0,
  };
}

async function fetchCustomersOverview(
  limit: number,
  withDeviceCounts: boolean,
): Promise<{
  rows: OrganizationOverviewRow[];
  totalOrganizations: number;
}> {
  // ONE round, not two. The counts used to be awaited AFTER the organization list, because
  // they were passed `organizationIds` derived from it — an argument the backend discards.
  // With the dependency gone the three requests are independent, which removes a full
  // request-latency stage from the dashboard's critical path: this hook was the gate that
  // turned a slow query into a two-stage page load (p90 page 19s against a 2.9s slowest
  // request), and it fires while the rest of the dashboard is also loading.
  //
  // Two count queries, not three: the managed devices online and offline right now partition the managed ones, so
  // total === active + inactive by construction. Summing locally is not an approximation.
  const [orgs, onlineCounts, offlineCounts] = await Promise.all([
    fetchOrganizations(),
    withDeviceCounts
      ? organizationCountsFor({ statuses: [DEVICE_STATUS.MANAGED], connectivity: [DEVICE_CONNECTIVITY.ONLINE] })
      : NO_COUNTS,
    withDeviceCounts
      ? organizationCountsFor({ statuses: [DEVICE_STATUS.MANAGED], connectivity: [DEVICE_CONNECTIVITY.OFFLINE] })
      : NO_COUNTS,
  ]);

  const { organizations, totalOrganizations } = orgs;
  if (organizations.length === 0) {
    return { rows: [], totalOrganizations };
  }

  const rows: OrganizationOverviewRow[] = organizations
    .map(org => {
      const active = onlineCounts.get(org.organizationId) || 0;
      const inactive = offlineCounts.get(org.organizationId) || 0;
      const total = active + inactive;
      const activePct = total > 0 ? Math.round((active / total) * 100) : 0;
      const inactivePct = total > 0 ? Math.round((inactive / total) * 100) : 0;

      return {
        id: org.id,
        organizationId: org.organizationId,
        name: org.name,
        websiteUrl: org.websiteUrl || '',
        imageUrl: org.image?.imageUrl || null,
        imageHash: org.image?.hash || null,
        total,
        active,
        inactive,
        activePct,
        inactivePct,
      };
    })
    .sort((a, b) => b.total - a.total)
    // The section lists the customers with the most devices: the limit applies after the sort, so it is a slice of
    // the read rather than `first: limit` (which would pick an arbitrary page, not the top ones).
    .slice(0, limit);

  return { rows, totalOrganizations };
}

/** How many customers the dashboard section lists: the hook's default limit, so its skeleton draws the same count. */
export const CUSTOMERS_OVERVIEW_LIMIT = 10;

/**
 * The device counts are read only for a person with View on Devices (RBAC, CU-17tkuw6b73x): for anyone else the backend
 * refuses them, and the section draws the customers alone.
 */
export function useCustomersOverview(limit: number = CUSTOMERS_OVERVIEW_LIMIT) {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const devices = usePermissionGate('DEVICES_VIEW');
  const withDeviceCounts = devices === 'allowed';

  const query = useQuery({
    queryKey: dashboardQueryKeys.orgStats(limit, withDeviceCounts),
    queryFn: () => fetchCustomersOverview(limit, withDeviceCounts),
    enabled: isAuthenticated && devices !== 'loading',
    staleTime: 3 * 60 * 1000,
    // Read again on every return to the dashboard, drawn over the last answer: no skeleton.
    refetchOnMount: 'always',
    gcTime: 10 * 60 * 1000,
    retry: retryUnlessRefused(1),
    retryDelay: 1000,
    throwOnError: false,
    refetchOnWindowFocus: false,
  });

  // Default `'open'` gate: `enabled` is false only until the session and the
  // person's access resolve, and that gate WILL open — so the section keeps its skeleton
  // meanwhile instead of falling into the "No Customers added yet" empty state.
  // `isLoading` also excludes paused, which `isPending` did not: offline, the
  // section used to skeleton forever.
  const state = queryState(query);

  return {
    rows: query.data?.rows ?? NO_ITEMS,
    loading: state.isLoading,
    isOffline: state.isOffline,
    canClaimEmpty: state.canClaimEmpty,
    error: state.error,
    totalOrganizations: query.data?.totalOrganizations ?? 0,
    refresh: query.refetch,
  };
}
