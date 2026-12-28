'use client';

import { Chevron01RightIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  actionColumn,
  Button,
  type ColumnDef,
  DataTable,
  GRID_MIN_WIDTH,
  Tag,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate, formatLogTime } from '@/lib/format-date';
import { formatCount } from '@/lib/format-number';
import { DEVICE_LOG_LEVEL_OPTIONS, deviceLogLevelVariant } from '../../../utils/device-log-level';
import type { DeviceLogEntry } from './device-log-entry';

/** How many lines one read of the list takes, and how many loading rows stand in for them. */
export const DEVICE_LOGS_PAGE_SIZE = 100;

/** A line of the table: the line itself and its row id (the cursor, made unique: lines can share one). */
export interface DeviceLogRow extends DeviceLogEntry {
  id: string;
}

export interface DeviceLogColumnsOptions {
  /**
   * The one device the list belongs to: its own hostname is implied, so a line from another host names it inside
   * its Message cell. Omitted on a list spanning several devices, which draws a Device column instead.
   */
  deviceHostname?: string;
  /** The Level funnel is drawn, inert: the list's loading form. */
  levelFilterPending: boolean;
  /** Opens the line's Log Details drawer: the row's own button, the way to it from the keyboard. */
  onOpen: (row: DeviceLogRow) => void;
}

/** `×3`: the line was repeated; nothing for a line seen once. */
function repeats(row: DeviceLogRow): string | null {
  return row.count != null && row.count > 1 ? `×${formatCount(row.count)}` : null;
}

/** The host a line names in its Message cell on one device's list: only another device's. */
function foreignHost(row: DeviceLogRow, deviceHostname: string | undefined): string | null {
  if (deviceHostname === undefined || !row.hostname || row.hostname === deviceHostname) return null;
  return row.hostname;
}

/** Level, with its filter: the same levels as the filter modal's field. `pending` draws the funnel inert. */
function levelColumn(pending: boolean): ColumnDef<DeviceLogRow> {
  return {
    id: 'level',
    header: 'Level',
    enableSorting: false,
    size: 120,
    cell: ({ row }) => (
      <Tag
        as="span"
        label={<span>{row.original.level}</span>}
        variant={deviceLogLevelVariant(row.original.level)}
        className="max-w-full"
      />
    ),
    meta: {
      label: 'Level',
      width: 'w-20 shrink-0 flex-none',
      filter: pending ? { options: [], pending: true } : { options: DEVICE_LOG_LEVEL_OPTIONS },
      gridCell: ({ row }) => (
        <DataTable.Cell
          tag={
            <Tag
              as="span"
              size="stamp"
              label={<span>{row.original.level}</span>}
              variant={deviceLogLevelVariant(row.original.level)}
            />
          }
        />
      ),
    },
  };
}

/**
 * The Device Logs columns: Time (the date under it, in place of the old day headings), Level, Device (a list spanning
 * several devices only), Count and Message, then the open button. Message is the last data column, so in the grid it
 * takes the free width. Every cell has a card form (`cell`) and a one-line grid form (`meta.gridCell`).
 */
export function deviceLogColumns({
  deviceHostname,
  levelFilterPending,
  onOpen,
}: DeviceLogColumnsOptions): ColumnDef<DeviceLogRow>[] {
  const multiDevice = deviceHostname === undefined;
  const columns: (ColumnDef<DeviceLogRow> | null)[] = [
    {
      id: 'time',
      header: 'Time',
      enableSorting: false,
      size: 160,
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          {/* text-code: fixed-width digits, so the times align down the column. */}
          <span className="truncate tabular-nums text-ods-text-primary text-code">
            {formatLogTime(row.original.timestamp)}
          </span>
          <span className="truncate text-ods-text-secondary text-h6">{formatDate(row.original.timestamp)}</span>
        </span>
      ),
      meta: {
        label: 'Time',
        width: 'w-32 shrink-0 flex-none',
        gridSecondLine: true,
        gridCell: ({ row }) => (
          <DataTable.Cell text={formatLogTime(row.original.timestamp)} secondary={formatDate(row.original.timestamp)} />
        ),
      },
    },
    levelColumn(levelFilterPending),
    multiDevice
      ? {
          id: 'device',
          header: 'Device',
          enableSorting: false,
          size: 200,
          cell: ({ row }) => <TruncateText>{row.original.hostname || EMPTY_VALUE}</TruncateText>,
          meta: {
            label: 'Device',
            width: 'w-48 shrink-0 flex-none',
            gridCell: ({ row }) => <DataTable.Cell text={row.original.hostname || EMPTY_VALUE} />,
          },
        }
      : null,
    {
      id: 'count',
      header: 'Count',
      enableSorting: false,
      size: 120,
      cell: ({ row }) => {
        const label = repeats(row.original);
        return label && <Tag as="span" variant="outline" label={<span>{label}</span>} />;
      },
      meta: {
        label: 'Count',
        width: 'w-16 shrink-0 flex-none',
        gridCell: ({ row }) => {
          const label = repeats(row.original);
          return (
            <DataTable.Cell
              tag={label && <Tag as="span" size="stamp" variant="outline" label={<span>{label}</span>} />}
            />
          );
        },
      },
    },
    {
      id: 'message',
      header: 'Message',
      enableSorting: false,
      size: 480,
      minSize: GRID_MIN_WIDTH.text,
      cell: ({ row }) => {
        const host = foreignHost(row.original, deviceHostname);
        return (
          <span className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
            <span className="min-w-0 flex-1 truncate text-ods-text-primary text-code">{row.original.message}</span>
            {host && (
              <Tag
                as="span"
                variant="outline"
                label={<span>{host}</span>}
                labelClassName="truncate"
                className="max-w-[12rem] shrink-0"
              />
            )}
          </span>
        );
      },
      meta: {
        label: 'Message',
        gridCell: ({ row }) => {
          const host = foreignHost(row.original, deviceHostname);
          return (
            <DataTable.Cell
              text={row.original.message}
              tag={host && <Tag as="span" size="stamp" variant="outline" label={<span>{host}</span>} />}
            />
          );
        },
      },
    },
    actionColumn<DeviceLogRow>({
      id: 'open',
      cell: ({ row }) => (
        // Its own click, not the row's: the row would open the drawer a second time.
        <div data-no-row-click className="flex items-center justify-end">
          <Button
            variant="transparent"
            size="icon"
            aria-label="Open log details"
            aria-haspopup="dialog"
            leftIcon={<Chevron01RightIcon className="text-ods-text-tertiary" />}
            onClick={() => onOpen(row.original)}
          />
        </div>
      ),
    }),
  ];
  return columns.filter(column => column !== null);
}
