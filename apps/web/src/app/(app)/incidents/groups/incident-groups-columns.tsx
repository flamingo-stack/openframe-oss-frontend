'use client';

import { GRID_ACTION_BUTTON_CLASS } from '@flamingo-stack/openframe-frontend-core/components/features';
import { Ellipsis01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  type ColumnDef,
  DataTable,
  GRID_ACTION_COLUMN_SIZE,
  GRID_MIN_WIDTH,
  type Row,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { OpenRowButton } from '@/app/components/shared/open-row-button';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { formatDateTime } from '@/lib/format-date';
import { openInNewTab } from '@/lib/open-in-new-tab';
import { pluralize } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { IncidentSeverityTag, IncidentStatusTag } from '../components/incident-tags';
import { INCIDENT_TYPE_LABELS, labelOf } from '../utils/incident-labels';
import { IncidentGroupAssignee } from './incident-group-assignee';
import { groupStatusTime } from './incident-group-row-labels';
import type { IncidentGroupRow } from './insight-group-row-fields';

/**
 * The grouped list's columns, read by the live table and its loading form alike. The ids double as the column
 * filters' keys, which are the URL's filter params: the Incident column filters by `type`.
 */
export const GROUP_COLUMNS = {
  incident: { id: 'type', header: 'Incident', width: 'flex-1 min-w-0' },
  affected: { id: 'affected', header: 'Affected', width: 'flex-1 min-w-0', hideAt: 'md' },
  detected: { id: 'detectedAt', header: 'Detected', width: 'w-[150px]', hideAt: 'lg', sortable: true },
  severity: { id: 'severity', header: 'Severity', width: 'w-[96px] content-md:w-[120px]' },
  status: { id: 'status', header: 'Status', width: 'w-[150px]', hideAt: 'lg' },
  assignee: { id: 'assigneeId', header: 'Assigned', width: 'w-[200px]', hideAt: 'lg' },
  actions: { id: 'actions', width: 'w-12 shrink-0 flex-none', align: 'right' },
  open: { id: 'open', width: 'w-12 shrink-0 flex-none', hideAt: 'md', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

/** The data columns' widths in the grid table, in px; Assigned takes the width the others leave. */
const GRID_SIZES = { incident: 360, affected: 260, detected: 160, severity: 140, status: 200, assignee: 240 } as const;

export interface GroupFilterOption {
  id: string;
  label: string;
  value: string;
}

/** A row while it is read is an id and nothing else (`loadingPlaceholderRows`): every field may be absent. */
type Cell = { row: Row<IncidentGroupRow> };

export const GROUP_GRID_ACTIONS_TRIGGER = (
  <Button
    variant="transparent"
    size="icon"
    leftIcon={<Ellipsis01Icon className="h-5 w-5" />}
    aria-label="More actions"
    className={GRID_ACTION_BUTTON_CLASS}
  />
);

function affectedText(row: IncidentGroupRow): string {
  return row.deviceCount === undefined ? '' : pluralize(row.deviceCount, 'device');
}

function typeText(row: IncidentGroupRow): string {
  return row.type ? labelOf(INCIDENT_TYPE_LABELS, row.type) : '';
}

function TwoLines({ text, secondary }: { text: string; secondary: string }) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-[var(--spacing-system-xxs)]">
      <TruncateText>{text}</TruncateText>
      <TruncateText variant="h6" tone="secondary">
        {secondary}
      </TruncateText>
    </div>
  );
}

function StatusCell({ row }: { row: IncidentGroupRow }) {
  return (
    <div className="flex min-w-0 flex-col items-start justify-center gap-[var(--spacing-system-xxs)]">
      <IncidentStatusTag status={row.status} />
      <TruncateText variant="h6" tone="secondary">
        {row.status ? groupStatusTime(row) : ''}
      </TruncateText>
    </div>
  );
}

interface GroupColumnsInput {
  /** The funnels' options; `null` while loading (the funnels are pending). */
  options: { type: GroupFilterOption[]; severity: GroupFilterOption[]; status: GroupFilterOption[] } | null;
  /** A single-status tab has no status to filter by. */
  statusLocked: boolean;
  /** The row's ⋯ menu; `grid`: with the bare trigger of a grid table's action column. */
  renderRowActions: (row: IncidentGroupRow, grid: boolean) => ReactNode;
}

const pending = <T,>(options: T[] | undefined) => (options ? { options } : { options: [], pending: true as const });

export function incidentGroupColumns({
  options,
  statusLocked,
  renderRowActions,
}: GroupColumnsInput): ColumnDef<IncidentGroupRow>[] {
  return [
    {
      accessorKey: 'type',
      header: GROUP_COLUMNS.incident.header,
      cell: ({ row }: Cell) => <TwoLines text={row.original.title ?? ''} secondary={typeText(row.original)} />,
      enableSorting: false,
      size: GRID_SIZES.incident,
      meta: liveColumnMeta(GROUP_COLUMNS.incident, {
        label: 'Incident',
        filter: { ...pending(options?.type), title: 'Category' },
        gridCell: ({ row }: Cell) => (
          <DataTable.Cell text={row.original.title ?? ''} secondary={typeText(row.original) || undefined} />
        ),
      }),
    },
    {
      id: GROUP_COLUMNS.affected.id,
      header: GROUP_COLUMNS.affected.header,
      cell: ({ row }: Cell) => (
        <TwoLines text={affectedText(row.original)} secondary={row.original.organizationName ?? ''} />
      ),
      enableSorting: false,
      size: GRID_SIZES.affected,
      meta: liveColumnMeta(GROUP_COLUMNS.affected, {
        label: 'Affected',
        gridCell: ({ row }: Cell) => (
          <DataTable.Cell text={affectedText(row.original)} secondary={row.original.organizationName || undefined} />
        ),
      }),
    },
    {
      id: GROUP_COLUMNS.detected.id,
      header: GROUP_COLUMNS.detected.header,
      cell: ({ row }: Cell) => (
        <TwoLines
          text={row.original.detectedAt ? formatRelativeTime(row.original.detectedAt) : ''}
          secondary={row.original.detectedAt ? formatDateTime(row.original.detectedAt) : ''}
        />
      ),
      enableSorting: false,
      size: GRID_SIZES.detected,
      meta: liveColumnMeta(GROUP_COLUMNS.detected, {
        label: 'Detected',
        gridCell: ({ row }: Cell) => (
          <DataTable.Cell text={row.original.detectedAt ? formatDateTime(row.original.detectedAt) : ''} />
        ),
      }),
    },
    {
      accessorKey: 'severity',
      header: GROUP_COLUMNS.severity.header,
      cell: ({ row }: Cell) => (
        <div className="flex flex-col items-start">
          <IncidentSeverityTag severity={row.original.severity} />
        </div>
      ),
      enableSorting: false,
      size: GRID_SIZES.severity,
      meta: liveColumnMeta(GROUP_COLUMNS.severity, {
        label: 'Severity',
        filter: pending(options?.severity),
        gridCell: ({ row }: Cell) => <DataTable.Cell tag={<IncidentSeverityTag severity={row.original.severity} />} />,
      }),
    },
    {
      accessorKey: 'status',
      header: GROUP_COLUMNS.status.header,
      cell: ({ row }: Cell) => <StatusCell row={row.original} />,
      enableSorting: false,
      size: GRID_SIZES.status,
      meta: liveColumnMeta(GROUP_COLUMNS.status, {
        label: 'Status',
        ...(statusLocked ? {} : { filter: pending(options?.status) }),
        gridCell: ({ row }: Cell) => (
          <DataTable.Cell
            tag={<IncidentStatusTag status={row.original.status} />}
            secondary={row.original.status ? groupStatusTime(row.original) || undefined : undefined}
          />
        ),
      }),
    },
    {
      id: GROUP_COLUMNS.assignee.id,
      header: GROUP_COLUMNS.assignee.header,
      cell: ({ row }: Cell) => (
        <div className="flex min-w-0 items-center">
          <IncidentGroupAssignee incident={row.original.title === undefined ? undefined : row.original} />
        </div>
      ),
      enableSorting: false,
      size: GRID_SIZES.assignee,
      minSize: GRID_MIN_WIDTH.media,
      meta: liveColumnMeta(GROUP_COLUMNS.assignee, { label: 'Assigned' }),
    },
    {
      id: GROUP_COLUMNS.actions.id,
      cell: ({ row }: Cell) => (
        <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
          {renderRowActions(row.original, false)}
        </div>
      ),
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(GROUP_COLUMNS.actions, {
        gridKind: 'action',
        gridCell: ({ row }: Cell) => (
          <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
            {renderRowActions(row.original, true)}
          </div>
        ),
      }),
    },
    {
      id: GROUP_COLUMNS.open.id,
      cell: ({ row }: Cell) => (
        <OpenRowButton label="Open in new tab" onClick={openInNewTab(routes.incidents.details(row.original.id))} />
      ),
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(GROUP_COLUMNS.open, {
        gridKind: 'action',
        gridCell: ({ row }: Cell) => (
          <OpenRowButton
            grid
            label="Open in new tab"
            onClick={openInNewTab(routes.incidents.details(row.original.id))}
          />
        ),
      }),
    },
  ];
}
