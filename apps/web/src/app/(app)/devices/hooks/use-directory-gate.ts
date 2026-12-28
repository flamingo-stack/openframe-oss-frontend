'use client';

import { graphql } from 'react-relay';
import type { useDirectoryGateQuery } from '@/__generated__/useDirectoryGateQuery.graphql';
import { useTenantManagementV2Gate } from '@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { useFeatureWithView } from '@/app/hooks/use-permission-gate';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { runtimeEnv } from '@/lib/runtime-config';

// Every status but NEVER. "Generate Connection Link" creates the record before anyone consents, and the link goes to
// the customer's admin, so a connection that never synced has nothing to show however long it waits. One that synced
// and was disconnected keeps its data, read-only, so it still counts.
const directoryGateQuery = graphql`
  query useDirectoryGateQuery($list: Boolean!) {
    directoryConnections(first: 1, filter: { lastSyncStatuses: [SUCCESS, ERROR] }) @include(if: $list) {
      totalCount
    }
  }
`;

/**
 * The tenant's directories on the device screens: SaaS only, behind Tenant Management Phase 2 (`tenant-management` and
 * `tenant-management-v2`, whose `'loading'` and `'off'` it returns as they are), and only once a connection has synced
 * (D30). The flags say the module exists, which is every tenant; a tenant with no synced directory has no directory
 * users, USER or SOURCES to show, and keeps the machine's local accounts. With roles on, only for a person with View on
 * Cloud tenants, which the count and the directory's own reads need (RBAC, CU-17tkuw6b73x).
 *
 * A failed count reads as `off`: the screens as they are without the module, which lose nothing a tenant relies on. A
 * first sync shows at the store's expiry.
 *
 * Each call asks for itself and keeps its own answer, so read it once per screen and hand the answer down. Two
 * readers can disagree after a failed count: one read `off`, the next asks again and reads `on`.
 */
export function useDirectoryGate(): FeatureFlagGate {
  return useDirectoryGateAnswer().gate;
}

export interface DirectoryGateAnswer {
  gate: FeatureFlagGate;
  /**
   * The gate is the count's own answer: what this tenant has, which can be kept past the visit. `false` while it
   * waits, after a failed count (it reads `off` but says nothing about the tenant's directories), and when the app
   * mode, the flags or the person's access answered instead: those are read on every visit, never kept.
   */
  counted: boolean;
}

/** `useDirectoryGate` with whether its answer can be kept (only the count's can). */
export function useDirectoryGateAnswer(): DirectoryGateAnswer {
  const flag = useFeatureWithView(useTenantManagementV2Gate(), 'CLOUD_TENANTS_VIEW');
  const isSaas = runtimeEnv.appMode() === 'saas-tenant';
  const { data, isLoading } = useNonSuspendingQuery<useDirectoryGateQuery>(
    directoryGateQuery,
    { list: true },
    isSaas && flag === 'on',
  );
  if (!isSaas) return { gate: 'off', counted: false };
  if (flag !== 'on') return { gate: flag, counted: false };
  if (isLoading) return { gate: 'loading', counted: false };
  // An answered count is read even at zero; nothing read is a count that failed.
  const connections = data.directoryConnections;
  if (!connections) return { gate: 'off', counted: false };
  return { gate: connections.totalCount > 0 ? 'on' : 'off', counted: true };
}
