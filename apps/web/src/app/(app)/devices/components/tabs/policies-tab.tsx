'use client';

import { PoliciesTable, type PolicyTableRow } from '@flamingo-stack/openframe-frontend-core/components/features';
import { FolderShieldIcon, SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Input, LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { DEVICE_POLICIES_TABLE_SETTINGS } from '@/app/(app)/monitoring/components/monitoring-table-settings';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { routes } from '@/lib/routes';
import type { Device, DevicePolicy } from '../../types/device.types';
import { TabAdminOnlyEmptyState } from './tab-admin-only-empty-state';
import { TabEmptyState } from './tab-empty-state';
import { TabUnsupportedEmptyState } from './tab-unsupported-empty-state';

interface PoliciesTabProps {
  device: Device | null;
}

/** Per-device pass/fail mapped onto the same status look the monitoring table uses. */
function toStatus(response: DevicePolicy['response']): PolicyTableRow['status'] {
  if (response === 'pass') return { label: 'Compliant', variant: 'success' };
  if (response === 'fail') return { label: 'Failing', variant: 'error' };
  return { label: 'Pending', variant: 'warning' };
}

function parsePlatforms(platform: string | undefined): string[] {
  if (!platform) return [];
  return platform
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);
}

export function PoliciesTab({ device }: PoliciesTabProps) {
  // The device has not answered: the search and the table draw their loading state.
  const loading = useLoadingScope();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();
  // Which table the tab draws (`data-table-grid`). Until the flag answers the table is in a loading scope.
  const tableGate = useTableGridGate();

  const policies = useMemo(() => device?.policies ?? [], [device]);

  const rows = useMemo<PolicyTableRow[]>(() => {
    const query = search.trim().toLowerCase();
    return policies
      .filter(
        policy =>
          !query ||
          policy.name.toLowerCase().includes(query) ||
          (policy.description ?? '').toLowerCase().includes(query),
      )
      .map(policy => ({
        id: String(policy.id),
        name: policy.name,
        description: policy.description,
        critical: policy.critical,
        severityLabel: policy.critical ? 'Critical' : 'Low',
        status: toStatus(policy.response),
        platforms: parsePlatforms(policy.platform),
        actions: [{ label: 'Policy Details', onClick: () => router.push(routes.monitoring.policy(policy.id)) }],
        href: routes.monitoring.policy(policy.id),
      }));
  }, [policies, search, router]);

  if (!loading && !device) {
    return (
      <TabEmptyState
        icon={<FolderShieldIcon />}
        title="No policies applied"
        description="Compliance policies for this device will appear here."
      />
    );
  }

  // Policies are evaluated by Fleet, which the person's role may not read (only the Owner and Admins, for now).
  if (!loading && device?.sources?.fleet === 'skipped-no-access') {
    return <TabAdminOnlyEmptyState icon={<FolderShieldIcon />} />;
  }

  // An OS below Fleet's minimum and no live Fleet: policies are evaluated by Fleet, so none will ever report here.
  if (!loading && device?.sources?.fleet === 'skipped-unsupported') {
    return <TabUnsupportedEmptyState icon={<FolderShieldIcon />} />;
  }

  // Genuinely no policies (no data before any search/filter manipulation) → the
  // plain design empty state: icon + title + description only — the
  // rich onboarding version stays on the Monitoring page. A search with zero
  // matches keeps the table chrome and its compact empty state below.
  if (!loading && policies.length === 0) {
    return (
      <TabEmptyState
        icon={<FolderShieldIcon />}
        title="No policies yet"
        description="Rules that automatically enforce settings, configurations, and security standards across devices will be displayed here."
      />
    );
  }

  // Hide the search on a truly empty table (no rows, no active search) so the tab shows only
  // the centered empty state — matching the table's hidden header.
  const showSearch = loading || rows.length > 0 || search.trim().length > 0;

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]" style={containerStyle}>
      {showSearch && (
        <div
          ref={toolbarRef}
          className="sticky top-0 z-20 -my-[var(--spacing-system-l)] bg-ods-bg py-[var(--spacing-system-l)]"
        >
          <Input
            userValue
            placeholder="Search for Policies"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full"
            startAdornment={<SearchIcon className="h-4 w-4 content-md:h-6 content-md:w-6" />}
          />
        </div>
      )}

      <LoadingWhen loading={tableGate === 'loading'}>
        <PoliciesTable
          rows={rows}
          isLoading={loading}
          stickyHeader
          stickyHeaderOffset={stickyHeaderOffset}
          rowAsLink
          // No height of its own: the tab is a section of the device's page, which scrolls.
          layout={tableLayoutFor(tableGate)}
          tableSettings={DEVICE_POLICIES_TABLE_SETTINGS}
          emptyState={{
            icon: <FolderShieldIcon />,
            title: 'No policies applied',
            description: search.trim()
              ? `No results for "${search.trim()}".`
              : 'Compliance policies for this device will appear here.',
          }}
        />
      </LoadingWhen>
    </div>
  );
}
