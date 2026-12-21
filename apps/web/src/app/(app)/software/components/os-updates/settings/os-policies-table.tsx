'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { ShieldCheckIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useDataTable, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ColumnDef, type Row, TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment, useLazyLoadQuery } from 'react-relay';
import type {
  osPoliciesTable_policy$data,
  osPoliciesTable_policy$key,
} from '@/__generated__/osPoliciesTable_policy.graphql';
import type { osPoliciesTableQuery as OsPoliciesTableQueryType } from '@/__generated__/osPoliciesTableQuery.graphql';
import { EmptyState, liveColumnMeta } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { ValueText } from '@/app/components/shared/value-text';
import { routes } from '@/lib/routes';
import { productTypeLabel, restartLabel } from '../shared/os-update-presentation';
import { customersLabel } from '../shared/use-os-customers';
import { OS_POLICIES_SETTINGS_KEY, OS_POLICIES_COLUMNS as COLUMNS } from './os-policies-columns';
import { OsPolicyIncidentsCell } from './os-policy-incidents-cell';
import { OsPolicyWhenCell } from './os-policy-when-cell';

const osPoliciesTableQuery = graphql`
  query osPoliciesTableQuery {
    osUpdatePolicies {
      ...osPoliciesTable_policy
    }
  }
`;

const osPoliciesTableFragment = graphql`
  fragment osPoliciesTable_policy on OsUpdatePolicy @relay(plural: true) {
    id
    name
    enabled
    osProductType
    organizationIds
    deviceCount
    restartDeadlineSeconds
    ...osPolicyWhenCell_policy
    ...osPolicyIncidentsCell_policy
  }
`;

type OsPolicyRow = osPoliciesTable_policy$data[number];

/**
 * The policies columns: plain fields read from the table's own row, the composite cells from their fragments. A loading
 * row (`loadingPlaceholderRows`) holds an id only, so a plain cell reads its field as possibly absent.
 */
export const OS_POLICIES_COLUMN_DEFS: ColumnDef<OsPolicyRow>[] = [
  {
    id: COLUMNS.name.id,
    header: COLUMNS.name.header,
    cell: ({ row }: { row: Row<OsPolicyRow> }) => <TruncateText>{row.original.name}</TruncateText>,
    size: 220,
    meta: liveColumnMeta(COLUMNS.name),
  },
  {
    id: COLUMNS.type.id,
    header: COLUMNS.type.header,
    cell: ({ row }: { row: Row<OsPolicyRow> }) => (
      <TruncateText>{row.original.name ? (productTypeLabel(row.original.osProductType) ?? 'Any') : ''}</TruncateText>
    ),
    size: 150,
    meta: liveColumnMeta(COLUMNS.type),
  },
  {
    id: COLUMNS.customers.id,
    header: COLUMNS.customers.header,
    cell: ({ row }: { row: Row<OsPolicyRow> }) => (
      <TruncateText>{row.original.organizationIds ? customersLabel(row.original.organizationIds) : ''}</TruncateText>
    ),
    size: 170,
    meta: liveColumnMeta(COLUMNS.customers),
  },
  {
    id: COLUMNS.devices.id,
    header: COLUMNS.devices.header,
    cell: ({ row }: { row: Row<OsPolicyRow> }) => <ValueText value={row.original.deviceCount} skeletonWidth="w-10" />,
    size: 110,
    meta: liveColumnMeta(COLUMNS.devices),
  },
  {
    id: COLUMNS.autoUpdate.id,
    header: COLUMNS.autoUpdate.header,
    cell: ({ row }: { row: Row<OsPolicyRow> }) => (
      <ValueText value={row.original.name ? (row.original.enabled ? 'On' : 'Off') : null} skeletonWidth="w-10" />
    ),
    size: 130,
    meta: liveColumnMeta(COLUMNS.autoUpdate),
  },
  {
    id: COLUMNS.restart.id,
    header: COLUMNS.restart.header,
    cell: ({ row }: { row: Row<OsPolicyRow> }) => (
      <TruncateText>{row.original.name ? restartLabel(row.original.restartDeadlineSeconds) : ''}</TruncateText>
    ),
    size: 190,
    meta: liveColumnMeta(COLUMNS.restart),
  },
  {
    id: COLUMNS.when.id,
    header: COLUMNS.when.header,
    cell: ({ row }: { row: Row<OsPolicyRow> }) => <OsPolicyWhenCell policy={row.original} />,
    size: 210,
    meta: liveColumnMeta(COLUMNS.when),
  },
  {
    id: COLUMNS.incidents.id,
    header: COLUMNS.incidents.header,
    cell: ({ row }: { row: Row<OsPolicyRow> }) => <OsPolicyIncidentsCell policy={row.original} />,
    size: 130,
    meta: liveColumnMeta(COLUMNS.incidents),
  },
  openRowColumn<OsPolicyRow>(COLUMNS.open, row => ({
    label: 'Open in new tab',
    href: routes.software.osPolicy(row.id),
  })),
];

const getRowId = (row: OsPolicyRow) => row.id;
const rowHref = (row: OsPolicyRow) => routes.software.osPolicy(row.id);

/** The tenant's auto-update policies (design P1): every one, a handful at most, unpaged. */
export function OsPoliciesTable({ revision, loading }: { revision: number; loading: boolean }) {
  return (
    <LoadingSuspense label="Loading policies" gated={loading}>
      <OsPoliciesReader revision={revision} />
    </LoadingSuspense>
  );
}

function OsPoliciesReader({ revision }: { revision: number }) {
  const tableGrid = useTableGrid(OS_POLICIES_SETTINGS_KEY);
  if (useLoadingScope()) {
    return (
      <LiveTable
        {...tableGrid}
        columns={OS_POLICIES_COLUMN_DEFS}
        pageSize={3}
        itemName="policy"
        itemNamePlural="policies"
        stickyHeader={false}
      />
    );
  }
  return <OsPoliciesList revision={revision} />;
}

function OsPoliciesList({ revision }: { revision: number }) {
  const tableGrid = useTableGrid(OS_POLICIES_SETTINGS_KEY);
  const data = useLazyLoadQuery<OsPoliciesTableQueryType>(
    osPoliciesTableQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: revision },
  );
  const rows = useFragment<osPoliciesTable_policy$key>(osPoliciesTableFragment, data.osUpdatePolicies);
  const table = useDataTable<OsPolicyRow>({
    data: rows as OsPolicyRow[],
    columns: OS_POLICIES_COLUMN_DEFS,
    getRowId,
    enableSorting: false,
    manualPagination: true,
  });

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<ShieldCheckIcon />}
        title="No policies yet"
        description="Turning on “Auto-update all devices” creates two policies: Workstations and Servers. Every device goes into one of them. Or add your own policy."
      />
    );
  }

  return (
    <LiveTable
      {...tableGrid}
      table={table}
      pageSize={Math.max(rows.length, 1)}
      itemName="policy"
      itemNamePlural="policies"
      totalCount={rows.length}
      stickyHeader={false}
      rowHref={rowHref}
    />
  );
}
