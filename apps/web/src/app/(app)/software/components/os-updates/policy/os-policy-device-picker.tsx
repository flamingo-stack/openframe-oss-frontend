'use client';

import {
  type DeviceSelectorNarrowing,
  EMPTY_NARROWING,
  narrowingToFilter,
  type SubTab,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo, useState } from 'react';
import { ContentErrorBoundary } from '@/app/components/shared/content-error-boundary';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { OsPolicyPickerLists } from './os-policy-picker-lists';
import type { PolicyDeviceSelection } from './use-policy-device-selection';

interface OsPolicyDevicePickerProps {
  /** The stored policy's id; null for a new one. */
  policyId: string | null;
  selection: PolicyDeviceSelection;
  disabled?: boolean;
}

/**
 * Device Selection on the policy form (design P2): Available Devices / Selected Devices, search, filters, Add All
 * Devices. The lists, their search, filters and paging are the server's; the picks are the form's until Save.
 */
export function OsPolicyDevicePicker({ policyId, selection, disabled }: OsPolicyDevicePickerProps) {
  const [activeTab, setActiveTab] = useState<SubTab>('available');
  const [search, setSearch] = useState('');
  const [narrowing, setNarrowing] = useState<DeviceSelectorNarrowing>(EMPTY_NARROWING);
  const debouncedSearch = useDebounce(search, 300);
  const filter = useMemo(() => narrowingToFilter(narrowing), [narrowing]);
  const { deferredFilters, deferredSearch } = useDeferredQuery(filter, debouncedSearch);

  // Each tab narrows its own list: one tab's search carried into the other would hide rows nobody filtered.
  const handleTabChange = (tab: SubTab) => {
    setActiveTab(tab);
    setSearch('');
    setNarrowing(EMPTY_NARROWING);
  };

  return (
    <ContentErrorBoundary label="Devices" resetKey={policyId ?? 'new'}>
      <OsPolicyPickerLists
        policyId={policyId}
        selection={selection}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        search={search}
        onSearchChange={setSearch}
        narrowing={narrowing}
        onNarrowingChange={setNarrowing}
        deferred={{ filter: deferredFilters, search: deferredSearch }}
        disabled={disabled}
      />
    </ContentErrorBoundary>
  );
}
