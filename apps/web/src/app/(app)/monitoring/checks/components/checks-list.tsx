'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { DataTable, Input, PageLayout, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { checksListQuery as ChecksListQueryType } from '@/__generated__/checksListQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { routes } from '@/lib/routes';
import { toggleCheck } from '../hooks/check-actions';
import { useCheckEditAccess } from '../hooks/use-check-edit-access';
import { useCheckMutations } from '../hooks/use-check-mutations';
import { type Check, toCheck } from '../utils/check-transform';
import { type CheckDialog, CheckDialogs } from './check-dialogs';
import { ChecksTable } from './checks-table';
import type { CheckTableRow } from './checks-table-row';

/** Every built-in check as it runs for every device. */
const checksListQuery = graphql`
  query checksListQuery {
    insightChecks(scopeType: GLOBAL) {
      ...checkTransform_insightCheck
    }
  }
`;

/**
 * `/monitoring/checks`: every built-in health check with its default for all devices and how many
 * exceptions change it. A row opens the check's page; with Manage on Monitoring a check is switched on or off, its
 * default edited and an exception added from the row.
 */
export function ChecksList() {
  const [search, setSearch] = useState('');
  return (
    <PageLayout title="Checks" className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]">
      {/* The search pins with the column header under it (the card rows scroll with the page). */}
      <DataTable.Frame className="flex flex-col gap-[var(--spacing-system-l)]">
        <DataTable.Frame.Toolbar className="-my-[var(--spacing-system-l)] py-[var(--spacing-system-l)]">
          <Input
            userValue
            placeholder="Search for Checks"
            value={search}
            onChange={event => setSearch(event.target.value)}
            startAdornment={<SearchIcon />}
          />
        </DataTable.Frame.Toolbar>
        <ContentErrorBoundary message="Couldn't load the checks.">
          <TableLayoutScope>
            <ChecksListIsland search={search} />
          </TableLayoutScope>
        </ContentErrorBoundary>
      </DataTable.Frame>
    </PageLayout>
  );
}

function ChecksListIsland({ search }: { search: string }) {
  return (
    <LoadingSuspense label="Loading checks">
      <ChecksListReader search={search} />
    </LoadingSuspense>
  );
}

function ChecksListReader({ search }: { search: string }) {
  if (useLoadingScope()) return <ChecksTable />;
  return <ChecksListLive search={search} />;
}

function matches(check: Check, search: string): boolean {
  const words = search.trim().toLowerCase();
  return !words || check.name.toLowerCase().includes(words) || check.description.toLowerCase().includes(words);
}

function ChecksListLive({ search }: { search: string }) {
  const router = useRouter();
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<ChecksListQueryType>(
    checksListQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const checks = data.insightChecks.map(toCheck);
  const { shown, pending, requires } = useCheckEditAccess();
  const [open, setOpen] = useState<{ check: Check; dialog: CheckDialog } | null>(null);
  const mutations = useCheckMutations();

  const rows: CheckTableRow[] = checks
    .filter(check => matches(check, search))
    .map(check => ({
      id: check.id,
      check,
      open: () => router.push(routes.monitoring.check(check.check)),
      actions: shown
        ? {
            busy: pending || mutations.isSaving,
            requires,
            toggle: (enabled: boolean) => toggleCheck(check, enabled, mutations, dialog => setOpen({ check, dialog })),
            editDefault: () => setOpen({ check, dialog: { kind: 'edit-default' } }),
            addOverride: () => setOpen({ check, dialog: { kind: 'override', editing: null } }),
          }
        : null,
    }));

  return (
    <>
      <ChecksTable rows={rows} />
      {open && (
        <CheckDialogs
          check={checks.find(check => check.check === open.check.check) ?? open.check}
          dialog={open.dialog}
          onDialog={dialog => setOpen(dialog ? { check: open.check, dialog } : null)}
          mutations={mutations}
        />
      )}
    </>
  );
}
