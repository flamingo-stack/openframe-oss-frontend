'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { ShieldCheckIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type DataTableSortState,
  useDataTable,
  useLoadingScope,
  type ColumnDef,
  type Row,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useFragment, useLazyLoadQuery } from 'react-relay';
import type {
  osPoliciesTable_policy$data,
  osPoliciesTable_policy$key,
} from '@/__generated__/osPoliciesTable_policy.graphql';
import type { osPoliciesTableQuery as OsPoliciesTableQueryType } from '@/__generated__/osPoliciesTableQuery.graphql';
import { EmptyState, liveColumnMeta, oneLineEmptyState } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { ValueText } from '@/app/components/shared/value-text';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { routes } from '@/lib/routes';
import { multiColumnFilter } from '../../shared/column-filters';
import { nextSortState } from '../shared/next-sort-state';
import { productTypeLabel, restartLabel } from '../shared/os-update-presentation';
import { type CustomerFunnel, useCustomerFunnel } from '../shared/use-customer-funnel';
import { customersLabel } from '../shared/use-os-customers';
import { OS_POLICIES_SETTINGS_KEY, OS_POLICIES_COLUMNS as COLUMNS } from './os-policies-columns';
import { POLICY_TYPE_OPTIONS, visiblePolicies } from './os-policies-rows';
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
 * row (`loadingPlaceholderRows`) holds an id only, so a plain cell reads its field as possibly absent. Type and
 * Customers carry their funnels, Devices its sort (design P1). Incidents only where incidents are grouped
 * (`incident-groups`), as the policy form's incident fields; kept while the flag is unanswered, so the loading table
 * has the loaded one's columns.
 */
export function osPoliciesColumnDefs(customers: CustomerFunnel, incidentsGrouped: boolean): ColumnDef<OsPolicyRow>[] {
  const columns: ColumnDef<OsPolicyRow>[] = [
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
      meta: liveColumnMeta(COLUMNS.type, { filter: { options: POLICY_TYPE_OPTIONS } }),
    },
    {
      id: COLUMNS.customers.id,
      header: COLUMNS.customers.header,
      cell: ({ row }: { row: Row<OsPolicyRow> }) => (
        <TruncateText>{row.original.organizationIds ? customersLabel(row.original.organizationIds) : ''}</TruncateText>
      ),
      size: 170,
      meta: liveColumnMeta(COLUMNS.customers, { filter: customers }),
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
  return incidentsGrouped ? columns : columns.filter(column => column.id !== COLUMNS.incidents.id);
}

const getRowId = (row: OsPolicyRow) => row.id;
const rowHref = (row: OsPolicyRow) => routes.software.osPolicy(row.id);

type PolicyFilterKey = typeof COLUMNS.type.id | typeof COLUMNS.customers.id;
const NO_FILTERS: Record<PolicyFilterKey, string[]> = { [COLUMNS.type.id]: [], [COLUMNS.customers.id]: [] };

/** The table's funnels and sort, held above its boundary. */
interface PoliciesView {
  customers: CustomerFunnel;
  incidentsGrouped: boolean;
  filters: Record<PolicyFilterKey, string[]>;
  setFilters: (next: Record<PolicyFilterKey, string[]>) => void;
  sort: DataTableSortState | null;
  setSort: (next: DataTableSortState | null) => void;
}

/** The tenant's auto-update policies (design P1): every one, a handful at most, unpaged. */
export function OsPoliciesTable({ revision, loading }: { revision: number; loading: boolean }) {
  // Above the boundary: the funnel's customers and the picks outlive a refetch after a save.
  const customers = useCustomerFunnel();
  const incidentsGrouped = useFeatureFlagGate(INCIDENT_GROUPS_FLAG) !== 'off';
  const [filters, setFilters] = useState<Record<PolicyFilterKey, string[]>>(NO_FILTERS);
  const [sort, setSort] = useState<DataTableSortState | null>(null);
  const view: PoliciesView = { customers, incidentsGrouped, filters, setFilters, sort, setSort };
  return (
    <LoadingSuspense label="Loading policies" gated={loading}>
      <OsPoliciesReader revision={revision} view={view} />
    </LoadingSuspense>
  );
}

function OsPoliciesReader({ revision, view }: { revision: number; view: PoliciesView }) {
  const tableGrid = useTableGrid(OS_POLICIES_SETTINGS_KEY);
  if (useLoadingScope()) {
    return (
      <LiveTable
        {...tableGrid}
        columns={osPoliciesColumnDefs(view.customers, view.incidentsGrouped)}
        pageSize={3}
        itemName="policy"
        itemNamePlural="policies"
        stickyHeader={false}
      />
    );
  }
  return <OsPoliciesList revision={revision} view={view} />;
}

function OsPoliciesList({ revision, view }: { revision: number; view: PoliciesView }) {
  const tableGrid = useTableGrid(OS_POLICIES_SETTINGS_KEY);
  const data = useLazyLoadQuery<OsPoliciesTableQueryType>(
    osPoliciesTableQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: revision },
  );
  const rows = useFragment<osPoliciesTable_policy$key>(osPoliciesTableFragment, data.osUpdatePolicies);
  const visible = visiblePolicies(rows, { types: view.filters.type, customers: view.filters.customers }, view.sort);
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(view.filters, view.setFilters);
  const filtered = view.filters.type.length > 0 || view.filters.customers.length > 0;
  const table = useDataTable<OsPolicyRow>({
    data: visible,
    columns: osPoliciesColumnDefs(view.customers, view.incidentsGrouped),
    getRowId,
    enableSorting: false,
    manualPagination: true,
    state: { columnFilters },
    onColumnFiltersChange,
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
      pageSize={Math.max(visible.length, 1)}
      itemName="policy"
      itemNamePlural="policies"
      totalCount={visible.length}
      stickyHeader={false}
      sort={view.sort}
      onSortChange={columnId => view.setSort(nextSortState(view.sort, columnId))}
      emptyState={filtered ? oneLineEmptyState('No policies match these filters.') : undefined}
      rowHref={rowHref}
    />
  );
}
