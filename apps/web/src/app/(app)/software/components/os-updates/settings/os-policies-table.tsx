'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { ShieldCheckIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  useDataTable,
  useLoadingScope,
  type ColumnDef,
  type Row,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment, useLazyLoadQuery } from 'react-relay';
import type {
  osPoliciesTable_policy$data,
  osPoliciesTable_policy$key,
} from '@/__generated__/osPoliciesTable_policy.graphql';
import type { osPoliciesTableQuery as OsPoliciesTableQueryType } from '@/__generated__/osPoliciesTableQuery.graphql';
import { EmptyState, liveColumnMeta, oneLineEmptyState } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { NO_ITEMS } from '@/app/components/shared/no-next-page';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { ValueText } from '@/app/components/shared/value-text';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { routes } from '@/lib/routes';
import { multiColumnFilter } from '../../shared/column-filters';
import { customerFunnel, type FacetOption } from '../shared/facet-funnels';
import { productTypeLabel, restartLabel } from '../shared/os-update-presentation';
import { customersLabel } from '../shared/use-os-customers';
import { OS_POLICIES_SETTINGS_KEY, OS_POLICIES_COLUMNS as COLUMNS } from './os-policies-columns';
import { policyFilterInput, policyTypeFunnel } from './os-policies-filter';
import { OsPolicyIncidentsCell } from './os-policy-incidents-cell';
import { OsPolicyWhenCell } from './os-policy-when-cell';
import { type OsPoliciesView, useOsPoliciesView } from './use-os-policies-view';

const osPoliciesTableQuery = graphql`
  query osPoliciesTableQuery($filter: OsUpdatePolicyFilterInput, $sort: SortInput) {
    osUpdatePolicies(filter: $filter, sort: $sort) {
      ...osPoliciesTable_policy
    }
    # The funnels' options: each field's count the policies of the filter without that field.
    osUpdatePolicyFilters(filter: $filter) {
      osProductTypes {
        value
        label
        count
      }
      withoutOsProductTypeCount
      organizationIds {
        value
        label
        count
      }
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

/** The two funnels' facets, as the backend counts them. */
interface PolicyFacets {
  osProductTypes: readonly FacetOption[];
  withoutOsProductTypeCount: number;
  organizationIds: readonly FacetOption[];
}

/**
 * The policies columns: plain fields read from the table's own row, the composite cells from their fragments. A loading
 * row (`loadingPlaceholderRows`) holds an id only, so a plain cell reads its field as possibly absent. Type and
 * Customers carry their funnels, Devices its sort (design P1); `facets` null while they are read. Incidents only where incidents are grouped
 * (`incident-groups`), as the policy form's incident fields; kept while the flag is unanswered, so the loading table
 * has the loaded one's columns.
 */
export function osPoliciesColumnDefs(facets: PolicyFacets | null, incidentsGrouped: boolean): ColumnDef<OsPolicyRow>[] {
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
      meta: liveColumnMeta(COLUMNS.type, { filter: policyTypeFunnel(facets) }),
    },
    {
      id: COLUMNS.customers.id,
      header: COLUMNS.customers.header,
      cell: ({ row }: { row: Row<OsPolicyRow> }) => (
        <TruncateText>{row.original.organizationIds ? customersLabel(row.original.organizationIds) : ''}</TruncateText>
      ),
      size: 170,
      meta: liveColumnMeta(COLUMNS.customers, { filter: customerFunnel(facets?.organizationIds ?? NO_ITEMS) }),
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

/** What the boundary's children read from above it: the picks outlive a refetch after a save. */
interface OsPoliciesProps {
  revision: number;
  view: OsPoliciesView;
  incidentsGrouped: boolean;
}

/** The tenant's auto-update policies (design P1), filtered and sorted on the backend: a handful at most, unpaged. */
export function OsPoliciesTable({ revision, loading }: { revision: number; loading: boolean }) {
  const view = useOsPoliciesView();
  const incidentsGrouped = useFeatureFlagGate(INCIDENT_GROUPS_FLAG) !== 'off';
  return (
    <LoadingSuspense label="Loading policies" gated={loading}>
      <OsPoliciesReader revision={revision} view={view} incidentsGrouped={incidentsGrouped} />
    </LoadingSuspense>
  );
}

function OsPoliciesReader(props: OsPoliciesProps) {
  const tableGrid = useTableGrid(OS_POLICIES_SETTINGS_KEY);
  if (useLoadingScope()) {
    return (
      <LiveTable
        {...tableGrid}
        columns={osPoliciesColumnDefs(null, props.incidentsGrouped)}
        pageSize={3}
        itemName="policy"
        itemNamePlural="policies"
        stickyHeader={false}
      />
    );
  }
  return <OsPoliciesList {...props} />;
}

function OsPoliciesList({ revision, view, incidentsGrouped }: OsPoliciesProps) {
  const tableGrid = useTableGrid(OS_POLICIES_SETTINGS_KEY);
  const filter = policyFilterInput(view.query.selections.type, view.query.selections.customers);
  const data = useLazyLoadQuery<OsPoliciesTableQueryType>(
    osPoliciesTableQuery,
    { filter, sort: view.query.sort },
    { fetchPolicy: 'store-and-network', fetchKey: revision },
  );
  const rows = useFragment<osPoliciesTable_policy$key>(osPoliciesTableFragment, data.osUpdatePolicies);
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(view.selections, view.setSelections);
  const table = useDataTable<OsPolicyRow>({
    data: [...rows],
    columns: osPoliciesColumnDefs(data.osUpdatePolicyFilters, incidentsGrouped),
    getRowId,
    enableSorting: false,
    manualPagination: true,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  if (rows.length === 0 && !filter && !view.isPending) {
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
      sort={view.sortState}
      onSortChange={view.onSortChange}
      isPending={view.isPending}
      emptyState={oneLineEmptyState('No policies match these filters.')}
      rowHref={rowHref}
    />
  );
}
