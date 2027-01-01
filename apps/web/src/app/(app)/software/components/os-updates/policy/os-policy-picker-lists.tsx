/* oxlint-disable relay/must-colocate-fragment-spreads -- It spreads a step of a row shape that a mapper in another
 * module reads (`readInlineData`), or a fragment the page reads. Nothing in this module renders it. */
'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import type {
  DeviceFilterInput,
  DeviceSelectorNarrowing,
  SubTab,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery, usePaginationFragment } from 'react-relay';
import type { osPolicyPickerLists_assigned$key } from '@/__generated__/osPolicyPickerLists_assigned.graphql';
import type { osPolicyPickerLists_available$key } from '@/__generated__/osPolicyPickerLists_available.graphql';
import type { osPolicyPickerListsAssignedPaginationQuery } from '@/__generated__/osPolicyPickerListsAssignedPaginationQuery.graphql';
import type { osPolicyPickerListsAvailablePaginationQuery } from '@/__generated__/osPolicyPickerListsAvailablePaginationQuery.graphql';
import type { osPolicyPickerListsQuery as OsPolicyPickerListsQueryType } from '@/__generated__/osPolicyPickerListsQuery.graphql';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import { DEVICE_PICKER_TABLE_KEY, DevicePicker } from '@/app/components/shared/device-selector/device-picker';
import { DEVICE_PICKER_PAGE_SIZE } from '@/app/components/shared/device-selector/picker-narrowing';
import { NO_ITEMS } from '@/app/components/shared/no-next-page';
import { toRelayDeviceFilter } from '@/graphql/devices/to-relay-device-filter';
import { OsPolicyPickerFacets } from './os-policy-picker-facets';
import { toPolicyDevices } from './policy-device';
import { POLICY_DEVICE_COLUMNS, POLICY_PICKER_HIDDEN_COLUMNS } from './policy-device-columns';
import { policyPickerRows } from './policy-picker-rows';
import { policyDeviceKey, type PolicyDeviceSelection } from './use-policy-device-selection';
import { usePolicyPickerBulk } from './use-policy-picker-bulk';

/**
 * Both halves at once, under the same search and filters: switching tabs reads the store. The devices this policy
 * can take (in no policy, or in another one, which Save takes them from), and the stored policy's own; search, filters
 * and paging are the server's. `forPolicyId` is the stored policy, null for a new one.
 */
const osPolicyPickerListsQuery = graphql`
  query osPolicyPickerListsQuery(
    $policyId: ID!
    $forPolicyId: ID
    $stored: Boolean!
    $filter: DeviceFilterInput
    $search: String
    $first: Int!
  ) {
    ...osPolicyPickerLists_available
      @arguments(forPolicyId: $forPolicyId, filter: $filter, search: $search, first: $first)
    ...osPolicyPickerLists_assigned
      @arguments(policyId: $policyId, stored: $stored, filter: $filter, search: $search, first: $first)
  }
`;

const availableFragment = graphql`
  fragment osPolicyPickerLists_available on Query
  @refetchable(queryName: "osPolicyPickerListsAvailablePaginationQuery")
  @argumentDefinitions(
    forPolicyId: { type: "ID" }
    filter: { type: "DeviceFilterInput" }
    search: { type: "String" }
    first: { type: "Int", defaultValue: 20 }
    after: { type: "String" }
  ) {
    osUpdatePolicyAssignableDevices(
      withDevicesOfOtherPolicies: true
      policyId: $forPolicyId
      filter: $filter
      search: $search
      first: $first
      after: $after
    ) @connection(key: "osPolicyPickerLists_osUpdatePolicyAssignableDevices") {
      filteredCount
      edges {
        node {
          id
          machineId
          ...policyDevice_machine
          ...deviceSelectorFields_machine
        }
      }
    }
  }
`;

const assignedFragment = graphql`
  fragment osPolicyPickerLists_assigned on Query
  @refetchable(queryName: "osPolicyPickerListsAssignedPaginationQuery")
  @argumentDefinitions(
    policyId: { type: "ID!" }
    stored: { type: "Boolean!" }
    filter: { type: "DeviceFilterInput" }
    search: { type: "String" }
    first: { type: "Int", defaultValue: 20 }
    after: { type: "String" }
  ) {
    osUpdatePolicy(id: $policyId) @include(if: $stored) {
      assignedDevices(filter: $filter, search: $search, first: $first, after: $after)
        @connection(key: "osPolicyPickerLists_assignedDevices") {
        filteredCount
        edges {
          node {
            id
            machineId
            ...policyDevice_machine
            ...deviceSelectorFields_machine
          }
        }
      }
    }
  }
`;

export interface PolicyPickerListsProps {
  /** The stored policy's id; null for a new one. */
  policyId: string | null;
  selection: PolicyDeviceSelection;
  activeTab: SubTab;
  onTabChange: (tab: SubTab) => void;
  search: string;
  onSearchChange: (value: string) => void;
  narrowing: DeviceSelectorNarrowing;
  onNarrowingChange: (next: DeviceSelectorNarrowing) => void;
  /** What the lists are read with: the narrowing deferred, so a keystroke keeps the rows on screen. */
  deferred: { filter: DeviceFilterInput; search: string };
  disabled?: boolean;
}

/** The lists' read, the whole output of its own component: in its scope the reader draws the picker loading. */
export function OsPolicyPickerLists(props: PolicyPickerListsProps) {
  return (
    <LoadingSuspense label="Loading devices" className="contents">
      <PolicyPickerListsReader {...props} />
    </LoadingSuspense>
  );
}

function PolicyPickerListsReader(props: PolicyPickerListsProps) {
  if (useLoadingScope()) {
    return (
      <DevicePicker
        tableStorageKey={DEVICE_PICKER_TABLE_KEY.osUpdatePolicy}
        devices={NO_ITEMS}
        loading
        skeletonRows={DEVICE_PICKER_PAGE_SIZE}
        showSelectionModeRadio={false}
        getDeviceKey={policyDeviceKey}
        extraColumns={POLICY_DEVICE_COLUMNS}
        hideColumns={POLICY_PICKER_HIDDEN_COLUMNS}
      />
    );
  }
  return <PolicyPickerListsQuery {...props} />;
}

function PolicyPickerListsQuery(props: PolicyPickerListsProps) {
  const { policyId, selection, activeTab, deferred, disabled } = props;
  const filter = toRelayDeviceFilter(deferred.filter);
  const search = deferred.search || null;
  const data = useLazyLoadQuery<OsPolicyPickerListsQueryType>(
    osPolicyPickerListsQuery,
    {
      policyId: policyId ?? '',
      forPolicyId: policyId,
      stored: policyId !== null,
      filter,
      search,
      first: DEVICE_PICKER_PAGE_SIZE,
    },
    { fetchPolicy: 'store-and-network', fetchKey: useRetryKey() },
  );
  const available = usePaginationFragment<
    osPolicyPickerListsAvailablePaginationQuery,
    osPolicyPickerLists_available$key
  >(availableFragment, data);
  const assigned = usePaginationFragment<osPolicyPickerListsAssignedPaginationQuery, osPolicyPickerLists_assigned$key>(
    assignedFragment,
    data,
  );

  const availableConnection = available.data.osUpdatePolicyAssignableDevices;
  const assignedConnection = assigned.data.osUpdatePolicy?.assignedDevices;
  const narrowed =
    search !== null ||
    Object.values(filter ?? {}).some(value => (Array.isArray(value) ? value.length > 0 : value != null));
  const rows = policyPickerRows(
    { rows: toPolicyDevices(availableConnection.edges), filteredCount: availableConnection.filteredCount },
    { rows: toPolicyDevices(assignedConnection?.edges), filteredCount: assignedConnection?.filteredCount ?? 0 },
    selection,
    narrowed,
  );
  const bulk = usePolicyPickerBulk({ policyId, selection, filter, search });

  const isAvailable = activeTab === 'available';
  const half = isAvailable ? available : assigned;
  const loadMore = () => {
    if (half.hasNext && !half.isLoadingNext) half.loadNext(DEVICE_PICKER_PAGE_SIZE);
  };

  return (
    <OsPolicyPickerFacets policyId={policyId} half={isAvailable ? 'available' : 'assigned'}>
      {filterOptions => (
        <DevicePicker
          tableStorageKey={DEVICE_PICKER_TABLE_KEY.osUpdatePolicy}
          devices={isAvailable ? rows.available : rows.selected}
          loading={false}
          disabled={disabled || bulk.busy}
          showSelectionModeRadio={false}
          getDeviceKey={policyDeviceKey}
          extraColumns={POLICY_DEVICE_COLUMNS}
          hideColumns={POLICY_PICKER_HIDDEN_COLUMNS}
          selectedIds={isAvailable ? (selection.machineIds as Set<string>) : undefined}
          infiniteScroll={{
            hasNextPage: half.hasNext,
            isFetchingNextPage: half.isLoadingNext,
            onLoadMore: loadMore,
            skeletonRows: DEVICE_PICKER_PAGE_SIZE,
          }}
          server={{
            activeTab,
            onTabChange: props.onTabChange,
            search: props.search,
            onSearchChange: props.onSearchChange,
            narrowing: props.narrowing,
            onNarrowingChange: props.onNarrowingChange,
            filterOptions,
            selectedCount: selection.machineIds.size,
            totalCount: isAvailable ? rows.availableCount : rows.selectedCount,
            onAdd: device => selection.add([device]),
            onRemove: device => selection.remove([device]),
            onAddAll: () => bulk.addAll(availableConnection.filteredCount, rows.shownDropped),
            onRemoveAll: () => bulk.removeAll(assignedConnection?.filteredCount ?? 0, rows.shownAdded),
          }}
        />
      )}
    </OsPolicyPickerFacets>
  );
}
