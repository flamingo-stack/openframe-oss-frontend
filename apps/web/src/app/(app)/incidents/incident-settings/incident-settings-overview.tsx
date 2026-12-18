'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type ColumnDef,
  type Row,
  Tag,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentSettingsOverviewCustomerQuery as CustomerQueryType } from '@/__generated__/incidentSettingsOverviewCustomerQuery.graphql';
import { LiveTable } from '@/app/components/shared/live-table';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { routes } from '@/lib/routes';
import { SettingsSection } from './incident-settings-sections';

/** A customer that owns at least one section, and where each of its sections comes from. */
export interface IncidentSettingsOverviewRow {
  /** Raw `Organization.organizationId`. */
  organizationId: string;
  ownResponseTimes: boolean;
  ownTickets: boolean;
}

/** The customer's name: the overview gives only its id. Few customers own a section, so one read per row. */
const incidentSettingsOverviewCustomerQuery = graphql`
  query incidentSettingsOverviewCustomerQuery($organizationId: String!) {
    organizationByOrganizationId(organizationId: $organizationId) {
      name
    }
  }
`;

const OVERVIEW_COLUMNS = {
  customer: { id: 'customer', header: 'Customer', width: 'flex-1 min-w-0' },
  responseTimes: { id: 'responseTimes', header: 'Response Times', width: 'w-[140px] content-md:w-[180px]' },
  tickets: { id: 'tickets', header: 'Tickets', width: 'w-[120px] content-md:w-[180px]' },
} satisfies Record<string, TableSkeletonColumn>;

/** The rows the overview holds while it is read: few customers own a section. */
const OVERVIEW_SKELETON_ROWS = 3;

type Cell = { row: Row<IncidentSettingsOverviewRow> };

function SourceTag({ own }: { own: boolean | undefined }) {
  if (own === undefined) return null;
  return <Tag label={own ? 'Own' : 'Default'} variant={own ? 'primary' : 'outline'} />;
}

const COLUMNS: ColumnDef<IncidentSettingsOverviewRow>[] = [
  {
    id: OVERVIEW_COLUMNS.customer.id,
    header: OVERVIEW_COLUMNS.customer.header,
    size: 400,
    enableSorting: false,
    cell: ({ row }: Cell) => <CustomerName organizationId={row.original.organizationId} />,
    meta: liveColumnMeta(OVERVIEW_COLUMNS.customer, { label: 'Customer' }),
  },
  {
    id: OVERVIEW_COLUMNS.responseTimes.id,
    header: OVERVIEW_COLUMNS.responseTimes.header,
    size: 180,
    enableSorting: false,
    cell: ({ row }: Cell) => <SourceTag own={row.original.ownResponseTimes} />,
    meta: liveColumnMeta(OVERVIEW_COLUMNS.responseTimes, { label: 'Response Times' }),
  },
  {
    id: OVERVIEW_COLUMNS.tickets.id,
    header: OVERVIEW_COLUMNS.tickets.header,
    size: 180,
    enableSorting: false,
    cell: ({ row }: Cell) => <SourceTag own={row.original.ownTickets} />,
    meta: liveColumnMeta(OVERVIEW_COLUMNS.tickets, { label: 'Tickets' }),
  },
];

const customerSettingsHref = (row: IncidentSettingsOverviewRow) =>
  routes.customers.details(row.organizationId, { tab: 'incident-settings' });

/** The customers that do not take the tenant defaults in every section; a row opens the customer's own settings. */
export function IncidentSettingsOverview({ rows }: { rows?: IncidentSettingsOverviewRow[] }) {
  const grid = useTableGrid('incident-settings-overview');
  const table = useDataTable<IncidentSettingsOverviewRow>({
    data: rows ?? [],
    columns: COLUMNS,
    getRowId: row => row.organizationId,
    enableSorting: false,
  });
  return (
    <SettingsSection
      title="Customers With Their Own Settings"
      description="Each customer here uses its own values in at least one section. Every other customer uses these defaults."
    >
      {rows === undefined ? (
        <LiveTable
          columns={COLUMNS}
          skeletonRows={OVERVIEW_SKELETON_ROWS}
          itemName="customer"
          showRowCount={false}
          {...grid}
        />
      ) : rows.length === 0 ? (
        <p className="text-ods-text-secondary text-h6">Every customer uses the tenant defaults.</p>
      ) : (
        <LiveTable
          table={table}
          skeletonRows={OVERVIEW_SKELETON_ROWS}
          itemName="customer"
          showRowCount={false}
          rowHref={customerSettingsHref}
          {...grid}
        />
      )}
    </SettingsSection>
  );
}

/** The name cell's loading boundary, the whole output of its own component. */
function CustomerName({ organizationId }: { organizationId: string }) {
  return (
    <LoadingSuspense bare label="Loading customer">
      <CustomerNameReader organizationId={organizationId} />
    </LoadingSuspense>
  );
}

function CustomerNameReader({ organizationId }: { organizationId: string }) {
  if (useLoadingScope() || !organizationId) return <TruncateText>{''}</TruncateText>;
  return <CustomerNameLive organizationId={organizationId} />;
}

function CustomerNameLive({ organizationId }: { organizationId: string }) {
  const data = useLazyLoadQuery<CustomerQueryType>(
    incidentSettingsOverviewCustomerQuery,
    { organizationId },
    { fetchPolicy: 'store-or-network' },
  );
  // A customer deleted since it took its own settings shows its id.
  return <TruncateText>{data.organizationByOrganizationId?.name ?? organizationId}</TruncateText>;
}
