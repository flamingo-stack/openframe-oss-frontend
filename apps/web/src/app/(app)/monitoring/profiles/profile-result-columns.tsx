'use client';

import {
  actionColumn,
  type ColumnDef,
  type DataTableFilterOption,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import { ProfileDeviceRowActions } from './profile-device-row-actions';
import { ProfileIncidentCell } from './profile-incident-cell';
import type { ProfileResultRow } from './profile-result-row';
import type { ProfileIncident } from './use-profile-incidents';

/**
 * The columns of a table of PCs and their result: a profile's devices, or the Disk encryption page's. Each table puts
 * its own status and reason between the customer and the date.
 */
export function profileResultColumns({
  customer,
  status,
  reason,
  incidents,
}: {
  /**
   * The Customer column's id, the customers it offers on a table that filters by customer, and whether the name has the
   * link's colour (`accent`) or the text's.
   */
  customer: { id: string; filterOptions?: DataTableFilterOption[]; accent?: boolean };
  status: ColumnDef<ProfileResultRow>;
  reason: ColumnDef<ProfileResultRow>;
  incidents: ReadonlyMap<string, ProfileIncident>;
}): ColumnDef<ProfileResultRow>[] {
  return [
    {
      id: 'device',
      header: 'Device',
      size: 160,
      enableHiding: false,
      cell: ({ row }) => <TruncateText>{row.original.name}</TruncateText>,
    },
    {
      id: customer.id,
      header: 'Customer',
      size: 190,
      ...(customer.filterOptions && {
        meta: liveColumnMeta(
          { id: customer.id, header: 'Customer', width: 'w-[190px]' },
          { filter: { options: customer.filterOptions } },
        ),
      }),
      cell: ({ row: { original } }) =>
        original.customer ? (
          <Link
            href={routes.customers.details(original.customer.id)}
            data-no-row-click
            className="min-w-0 text-ods-accent underline hover:text-ods-accent-hover"
          >
            <TruncateText className={customer.accent ? 'text-inherit' : undefined}>
              {original.customer.name}
            </TruncateText>
          </Link>
        ) : (
          EMPTY_VALUE
        ),
    },
    status,
    reason,
    { id: 'since', header: 'Since', size: 110, cell: ({ row }) => formatDate(row.original.updatedAt) },
    {
      id: 'incident',
      header: 'Incident',
      size: 110,
      cell: ({ row }) => <ProfileIncidentCell incidentId={row.original.incidentId} incidents={incidents} />,
    },
    actionColumn<ProfileResultRow>({
      id: 'actions',
      cell: ({ row }) => (
        <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
          <ProfileDeviceRowActions row={row.original} />
        </div>
      ),
    }),
  ];
}
