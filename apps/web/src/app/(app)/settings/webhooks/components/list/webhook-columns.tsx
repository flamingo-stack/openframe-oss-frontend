import {
  actionColumn,
  type ColumnDef,
  DataTable,
  type Row,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { formatDateTime } from '@/lib/format-date';
import { eventTypesSummary } from '../../utils/webhook-event-types';
import type { WebhookRow } from '../../utils/webhook-row';
import { type Lines, OneLine, StatusTag, TwoLines } from './webhook-cells';

const COLUMNS = {
  name: { id: 'name', header: 'Name', width: 'flex-1 min-w-0' },
  events: { id: 'events', header: 'Events', width: 'w-[160px] shrink-0', hideAt: 'lg' },
  status: { id: 'status', header: 'Status', width: 'w-auto shrink-0 content-md:w-[120px]' },
  lastDelivery: { id: 'lastDelivery', header: 'Last Delivery', width: 'w-[180px] shrink-0', hideAt: 'md' },
} satisfies Record<string, TableSkeletonColumn>;

type Cell = { row: Row<WebhookRow> };

const nameLines = ({ name, url }: WebhookRow): Lines => ({ text: name, secondary: url });

function eventLines({ eventTypes }: WebhookRow): Lines {
  const { text, groups } = eventTypesSummary(eventTypes);
  return { text, secondary: groups };
}

function deliveryLines({ lastDelivery }: WebhookRow): Lines {
  if (!lastDelivery) return { text: 'No deliveries yet' };
  return { text: formatDateTime(lastDelivery.at), secondary: lastDelivery.delivered ? 'Delivered' : 'Failed' };
}

function linesColumn(layout: TableSkeletonColumn, size: number, lines: (row: WebhookRow) => Lines) {
  return {
    id: layout.id,
    header: layout.header,
    size,
    enableSorting: false,
    cell: ({ row }: Cell) => <TwoLines read={() => lines(row.original)} />,
    meta: liveColumnMeta(layout, {
      label: layout.header,
      gridCell: ({ row }: Cell) => <OneLine read={() => lines(row.original)} />,
    }),
  };
}

/** The list's columns, loaded and loading alike. `renderMenu`: a row's "…", absent for a person who may only look. */
export function webhookColumns(renderMenu: ((webhook: WebhookRow) => ReactNode) | null): ColumnDef<WebhookRow>[] {
  const columns: ColumnDef<WebhookRow>[] = [
    linesColumn(COLUMNS.name, 300, nameLines),
    linesColumn(COLUMNS.events, 160, eventLines),
    {
      id: COLUMNS.status.id,
      header: COLUMNS.status.header,
      size: 140,
      enableSorting: false,
      cell: ({ row }: Cell) => <StatusTag state={row.original.state} />,
      meta: liveColumnMeta(COLUMNS.status, {
        label: COLUMNS.status.header,
        gridCell: ({ row }: Cell) => <DataTable.Cell tag={<StatusTag state={row.original.state} />} />,
      }),
    },
    linesColumn(COLUMNS.lastDelivery, 260, deliveryLines),
  ];
  if (renderMenu) {
    columns.push(
      actionColumn<WebhookRow>({
        id: 'actions',
        cell: ({ row }) => (
          <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
            {renderMenu(row.original)}
          </div>
        ),
      }),
    );
  }
  return columns;
}
