'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { LoadingWhen, useDataTable, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { osVersionsSectionQuery as OsVersionsSectionQueryType } from '@/__generated__/osVersionsSectionQuery.graphql';
import { oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { useRevealHeld, useRevealPart } from '@/app/components/shared/reveal-together';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { RevealErrorBoundary } from '../shared/reveal-error-boundary';
import { OsVersionDevicesModal } from './os-version-devices-modal';
import { newestSupportedVersion, type OsVersionRow, toOsVersionRow } from './os-version-row';
import { buildOsVersionsColumns } from './os-versions-column-defs';
import { OS_VERSIONS_SETTINGS_KEY } from './os-versions-columns';

/** Every version on the fleet: there are a handful, never a page's worth. */
const VERSIONS_LIMIT = 100;

const osVersionsSectionQuery = graphql`
  query osVersionsSectionQuery($filter: OsVersionFilterInput, $first: Int) {
    osVersions(filter: $filter, first: $first) {
      edges {
        node {
          ...osVersionRow_osVersion
        }
      }
    }
  }
`;

interface OsVersionsSectionProps {
  organizationIds: readonly string[];
  revision: number;
  /** The module's flag has not answered: the table draws its loading form, reading nothing. */
  loading?: boolean;
}

const getRowId = (row: OsVersionRow) => row.osVersion;

/** The versions' part of the page's `RevealTogether`. */
const OS_VERSIONS_REVEAL = 'os-versions';

/**
 * OS versions (design 6489:155548): the Windows versions on the fleet's devices and when Microsoft stops updating each
 * one. A row opens its devices. OpenFrame does not upgrade a version: the note under the table says so.
 */
export function OsVersionsSection(props: OsVersionsSectionProps) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)]">
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <h2 className="text-ods-text-primary text-h2">OS versions</h2>
        <p className="text-ods-text-secondary text-h6">
          Windows versions on your devices and when Microsoft stops updating each one.
        </p>
      </div>
      <RevealErrorBoundary
        revealId={OS_VERSIONS_REVEAL}
        message="Couldn't load the OS versions."
        resetKey={props.organizationIds.join()}
      >
        <OsVersionsBoundary {...props} />
      </RevealErrorBoundary>
      <p className="text-ods-text-secondary text-h6">
        OpenFrame doesn&apos;t upgrade devices to a newer Windows version: you do that yourself.
      </p>
    </section>
  );
}

/** The versions' read, the whole output of its own component: in its scope the reader draws the table loading. */
function OsVersionsBoundary({ loading = false, ...props }: OsVersionsSectionProps) {
  return (
    <LoadingSuspense label="Loading OS versions" gated={loading}>
      <OsVersionsReader {...props} />
    </LoadingSuspense>
  );
}

function OsVersionsReader(props: OsVersionsSectionProps) {
  if (useLoadingScope()) return <LoadingOsVersionsTable />;
  return <OsVersionsTable {...props} />;
}

/** The table's loading form: in the boundary's scope, and while the page holds its sections (`RevealTogether`). */
function LoadingOsVersionsTable() {
  const tableGrid = useTableGrid(OS_VERSIONS_SETTINGS_KEY);
  return (
    <LiveTable
      {...tableGrid}
      columns={buildOsVersionsColumns(() => {})}
      pageSize={3}
      itemName="result"
      stickyHeader={false}
    />
  );
}

function OsVersionsTable({ organizationIds, revision }: OsVersionsSectionProps) {
  const tableGrid = useTableGrid(OS_VERSIONS_SETTINGS_KEY);
  const retryKey = useRetryKey();
  const ids = organizationIds.length > 0 ? [...organizationIds] : null;
  const data = useLazyLoadQuery<OsVersionsSectionQueryType>(
    osVersionsSectionQuery,
    { filter: ids ? { organizationIds: ids } : null, first: VERSIONS_LIMIT },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${revision}` },
  );
  const [picked, setPicked] = useState<OsVersionRow | null>(null);
  const rows = data.osVersions.edges.map(edge => toOsVersionRow(edge.node));
  const table = useDataTable<OsVersionRow>({
    data: rows,
    columns: buildOsVersionsColumns(setPicked),
    getRowId,
    enableSorting: false,
    manualPagination: true,
  });
  useRevealPart(OS_VERSIONS_REVEAL, true);
  // Held = the loading form, in a loading scope: its placeholder rows are drawn by cells that read their loading form.
  if (useRevealHeld()) {
    return (
      <LoadingWhen loading>
        <LoadingOsVersionsTable />
      </LoadingWhen>
    );
  }

  return (
    <>
      <LiveTable
        {...tableGrid}
        table={table}
        pageSize={Math.max(rows.length, 1)}
        itemName="result"
        totalCount={rows.length}
        stickyHeader={false}
        emptyState={oneLineEmptyState('No Windows versions reported yet.')}
        onRowClick={setPicked}
      />
      <OsVersionDevicesModal
        version={picked}
        onClose={() => setPicked(null)}
        organizationIds={organizationIds}
        newestVersion={newestSupportedVersion(rows)}
      />
    </>
  );
}
