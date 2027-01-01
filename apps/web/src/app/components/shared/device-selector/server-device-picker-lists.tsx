/* oxlint-disable openframe/component-shape -- Over 10 props or 3 effects since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import type {
  DeviceFilters,
  DeviceSelectorNarrowing,
  SubTab,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCallback, useMemo } from 'react';
import type { deviceSelectorFields_machine$key } from '@/__generated__/deviceSelectorFields_machine.graphql';
import type { Device } from '@/app/(app)/devices/types/device.types';
import { DevicePicker, type DevicePickerTableKey } from './device-picker';
import { DEVICE_PICKER_PAGE_SIZE, toDevices } from './picker-narrowing';

/**
 * One edge of a picker connection, as both halves select it: the device
 * selector step of the field ladder plus the two ids the selection marks are
 * keyed by. `assigned` is the Available half's per-row flag; the Selected half
 * has none, every row there being assigned by definition.
 */
export interface PickerEdge {
  readonly assigned?: boolean;
  readonly node:
    | (deviceSelectorFields_machine$key & { readonly id: string; readonly machineId: string | null | undefined })
    | null
    | undefined;
}

export interface PickerConnection {
  readonly filteredCount: number;
  readonly edges: ReadonlyArray<PickerEdge | null | undefined>;
}

/** One half of the picker — a connection plus its pagination handle. */
export interface PickerHalf {
  connection: PickerConnection | null | undefined;
  hasNext: boolean;
  isLoadingNext: boolean;
  loadNext: (count: number) => unknown;
}

interface ServerDevicePickerListsProps {
  /** The key this owner's picker keeps the viewer's column layout under (`DevicePicker`): one per owner. */
  tableStorageKey: DevicePickerTableKey;
  available: PickerHalf;
  selected: PickerHalf;
  /**
   * The WHOLE assignment, not `selected.connection.filteredCount`: the tab label
   * names what is assigned, and that does not drop because the user typed in
   * the search box. The narrowed number belongs to the list, which reports it
   * itself.
   */
  selectedCount: number;
  filterOptions: DeviceFilters;
  activeTab: SubTab;
  onTabChange: (tab: SubTab) => void;
  search: string;
  onSearchChange: (value: string) => void;
  narrowing: DeviceSelectorNarrowing;
  onNarrowingChange: (next: DeviceSelectorNarrowing) => void;
  /** Bulk work only — a single +/− must not lock the page it happens on. */
  busy: boolean;
  onAdd: (device: Device) => void;
  onRemove: (device: Device) => void;
  onAddAll: () => void;
  onRemoveAll: () => void;
  isDeviceDisabled?: (device: Device) => string | undefined;
  /** The halves have not been read yet (a client read); inside a loading scope the picker switches itself. */
  loading?: boolean;
  /**
   * Draw the picker's "Select Specific Devices / Select Devices by Criteria" radio, criteria disabled and tagged
   * "Coming Soon" (an owner whose API has no criteria yet, but whose design shows the choice). Default false.
   */
  showSelectionModeRadio?: boolean;
}

/**
 * Both lists of a server-driven picker over an owner's `availableDevices` /
 * `assignedDevices` pair — the wiring from two paginated connections to
 * `DeviceSelector`'s server mode, shared by every owner of such a pair (script
 * schedules, software bundles). The owner's component reads its own two
 * queries and hands the halves in.
 *
 * The halves are read TOGETHER rather than one per active tab: switching tabs
 * then costs nothing and never unmounts the picker (which would drop the search
 * box mid-typing).
 */
export function ServerDevicePickerLists({
  tableStorageKey,
  available,
  selected,
  selectedCount,
  filterOptions,
  activeTab,
  onTabChange,
  search,
  onSearchChange,
  narrowing,
  onNarrowingChange,
  busy,
  onAdd,
  onRemove,
  onAddAll,
  onRemoveAll,
  isDeviceDisabled,
  loading: loadingProp,
  showSelectionModeRadio = false,
}: ServerDevicePickerListsProps) {
  const loading = useLoadingScope() || !!loadingProp;
  const availableEdges = available.connection?.edges;
  const selectedEdges = selected.connection?.edges;

  const availableRows = useMemo(() => toDevices(availableEdges), [availableEdges]);
  const selectedRows = useMemo(() => toDevices(selectedEdges), [selectedEdges]);

  // Which rows are marked "in". Taken from the Available connection's per-row
  // `assigned` flag alone — the one place that answers it, and the only list
  // these marks are used on, since every row of the Selected tab is assigned by
  // definition.
  //
  // No local overlay on top: a click flips that very flag in the store (see
  // `assignmentUpdaters`), so what the row shows is what the store says, before
  // and after the response alike.
  const selectedKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const edge of availableEdges ?? []) {
      if (edge?.assigned && edge.node) keys.add(edge.node.machineId || edge.node.id);
    }
    return keys;
  }, [availableEdges]);

  const isAvailable = activeTab === 'available';
  const half = isAvailable ? available : selected;

  const loadMore = useCallback(() => {
    if (half.hasNext && !half.isLoadingNext) half.loadNext(DEVICE_PICKER_PAGE_SIZE);
  }, [half]);

  return (
    <DevicePicker
      tableStorageKey={tableStorageKey}
      devices={isAvailable ? availableRows : selectedRows}
      // While the halves are read the picker draws its own loading state: one picker page of rows.
      loading={loading}
      skeletonRows={DEVICE_PICKER_PAGE_SIZE}
      // The selector still draws its Add All / Remove All while loading: no write before the lists are read.
      disabled={busy || loading}
      showSelectionModeRadio={showSelectionModeRadio}
      // Only meaningful on Available: every row on the Selected tab is assigned
      // by definition, and the Selected tab shows removals by dropping the row.
      selectedIds={isAvailable ? selectedKeys : undefined}
      isDeviceDisabled={isDeviceDisabled}
      infiniteScroll={{
        hasNextPage: half.hasNext,
        isFetchingNextPage: half.isLoadingNext,
        onLoadMore: loadMore,
        // The next page the footer is waiting on is one picker page.
        skeletonRows: DEVICE_PICKER_PAGE_SIZE,
      }}
      server={{
        activeTab,
        onTabChange,
        search,
        onSearchChange,
        narrowing,
        onNarrowingChange,
        filterOptions,
        // Read straight off the owner record, with no local offset added on top:
        // an unconfirmed click already moved it, through the mutation's
        // optimistic layer (`assignmentUpdaters`), so the label keeps up with the
        // row without anyone counting the same click twice.
        selectedCount,
        totalCount: half.connection?.filteredCount,
        onAdd,
        onRemove,
        onAddAll,
        onRemoveAll,
      }}
    />
  );
}
