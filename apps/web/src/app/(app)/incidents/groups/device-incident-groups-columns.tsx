'use client';

import { AgentMark } from '@flamingo-stack/openframe-frontend-core/components';
import { GRID_ACTION_BUTTON_CLASS } from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  Button,
  type ColumnDef,
  DataTable,
  GRID_ACTION_COLUMN_SIZE,
  type Row,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { MouseEvent, ReactNode } from 'react';
import { OpenRowButton } from '@/app/components/shared/open-row-button';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import type { FilterOption } from '@/lib/filter-utils';
import { formatDateTime } from '@/lib/format-date';
import { openInNewTab } from '@/lib/open-in-new-tab';
import { routes } from '@/lib/routes';
import { IncidentSeverityTag } from '../components/incident-tags';
import { INCIDENT_COLUMNS } from '../components/incidents-table-columns';
import type { MingoAction } from '../hooks/use-fix-with-mingo';
import { clearedLine, MemberStatusTag } from './incident-group-affected-columns';
import { sourceText } from './incident-group-row-labels';
import { GROUP_COLUMNS, TwoLines, typeText } from './incident-groups-columns';
import type { IncidentGroupMember } from './insight-group-member-fields';
import { insightGroupGlobalId } from './insight-group-route';
import type { IncidentSource } from './insight-group-row-fields';

/** One incident on one device: the incident's name and the device's own finding in it. */
export interface DeviceIncident {
  member: IncidentGroupMember;
  title: string;
  type: string;
  /** What opened it; absent where the list did not ask for it (`incident-source` off). */
  source?: IncidentSource;
  severity: string;
  /** The raw `InsightGroup.insightGroupId`; null for a finding no incident has taken in. */
  insightGroupId: string | null;
}

export interface DeviceIncidentRow extends DeviceIncident {
  /** In the row, not in the columns: a table row is drawn again only when its own object changes. */
  mingoAction: MingoAction;
}

/** Where a row leads: the incident the finding is part of, or the finding itself when no incident took it in. */
export function incidentHref(row: DeviceIncident): string {
  return routes.incidents.details(row.insightGroupId ? insightGroupGlobalId(row.insightGroupId) : row.member.id);
}

/** Reads the row on the click, not while drawing it: a loading row has no finding to lead to. */
const openIncident = (row: DeviceIncident) => (event: MouseEvent<HTMLButtonElement>) =>
  openInNewTab(incidentHref(row))(event);

export const DEVICE_COLUMNS = {
  incident: { id: 'incident', header: 'Incident', width: 'flex-1 min-w-0' },
  source: GROUP_COLUMNS.source,
  severity: { id: 'severity', header: 'Severity', width: 'w-[96px] content-md:w-[120px]' },
  status: { id: 'status', header: 'On This Device', width: 'w-48 shrink-0' },
  joined: { id: 'joined', header: 'Joined', width: 'w-48 shrink-0', hideAt: 'lg' },
  actions: { id: 'actions', width: 'w-14 shrink-0' },
  mingo: INCIDENT_COLUMNS.mingo,
  open: INCIDENT_COLUMNS.open,
} satisfies Record<string, TableSkeletonColumn>;

/** A row while it is read is an id and nothing else (`loadingPlaceholderRows`): every field may be absent. */
type Cell = { row: Row<DeviceIncidentRow> };

const memberOf = (row: DeviceIncidentRow) => row.member ?? ({} as IncidentGroupMember);

/** A funnel's option with how many of the device's findings it would list. */
export type CountedOption = FilterOption & { count: number };

interface DeviceColumnsInput {
  /** The funnels' options; `null` while loading (the funnels are pending). */
  options: {
    status: CountedOption[];
    /** With `withSource` only. */
    source: CountedOption[];
  } | null;
  /** `incident-source`: the Source column, with its funnel. Off: no such column. */
  withSource: boolean;
  renderActions: (row: DeviceIncidentRow, grid: boolean) => ReactNode;
}

function sourceColumn(options: CountedOption[] | undefined): ColumnDef<DeviceIncidentRow> {
  return {
    id: DEVICE_COLUMNS.source.id,
    header: DEVICE_COLUMNS.source.header,
    cell: ({ row }: Cell) => (
      <div className="flex min-w-0 items-center">
        <TruncateText>{sourceText(row.original)}</TruncateText>
      </div>
    ),
    enableSorting: false,
    size: 140,
    meta: liveColumnMeta(DEVICE_COLUMNS.source, {
      label: 'Source',
      filter: options ? { options } : { options: [], pending: true },
      gridCell: ({ row }: Cell) => <DataTable.Cell text={sourceText(row.original)} />,
    }),
  };
}

/** The row's Mingo button, as `mingoActionFor` decides it. While the row is read it is drawn real, and inert. */
function MingoCell({ row, grid = false }: { row: DeviceIncidentRow; grid?: boolean }) {
  const action = useLoadingScope() ? undefined : row.mingoAction;
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <Button
        onClick={action?.onClick}
        variant={grid ? 'transparent' : 'outline'}
        size="icon"
        leftIcon={<AgentMark agent="mingo" className="size-5" />}
        aria-label={action?.label ?? 'Mingo'}
        title={action?.label}
        disabled={action ? action.disabled : true}
        loading={action?.loading}
        className={grid ? GRID_ACTION_BUTTON_CLASS : 'bg-ods-card'}
      />
    </div>
  );
}

export function deviceIncidentColumns({
  options,
  withSource,
  renderActions,
}: DeviceColumnsInput): ColumnDef<DeviceIncidentRow>[] {
  return [
    {
      id: DEVICE_COLUMNS.incident.id,
      header: DEVICE_COLUMNS.incident.header,
      cell: ({ row }: Cell) => <TwoLines text={row.original.title ?? ''} secondary={typeText(row.original)} />,
      enableSorting: false,
      size: 360,
      meta: liveColumnMeta(DEVICE_COLUMNS.incident, {
        label: 'Incident',
        gridCell: ({ row }: Cell) => (
          <DataTable.Cell text={row.original.title ?? ''} secondary={typeText(row.original) || undefined} />
        ),
      }),
    },
    ...(withSource ? [sourceColumn(options?.source)] : []),
    {
      id: DEVICE_COLUMNS.severity.id,
      header: DEVICE_COLUMNS.severity.header,
      cell: ({ row }: Cell) => (
        <div className="flex flex-col items-start">
          <IncidentSeverityTag severity={row.original.severity} />
        </div>
      ),
      enableSorting: false,
      size: 140,
      meta: liveColumnMeta(DEVICE_COLUMNS.severity, {
        label: 'Severity',
        gridCell: ({ row }: Cell) => <DataTable.Cell tag={<IncidentSeverityTag severity={row.original.severity} />} />,
      }),
    },
    {
      id: DEVICE_COLUMNS.status.id,
      header: DEVICE_COLUMNS.status.header,
      cell: ({ row }: Cell) => (
        <div className="flex min-w-0 flex-col items-start justify-center gap-[var(--spacing-system-xxs)]">
          <MemberStatusTag member={memberOf(row.original)} />
          <TruncateText variant="h6" tone="secondary">
            {clearedLine(memberOf(row.original)) ?? ''}
          </TruncateText>
        </div>
      ),
      enableSorting: false,
      size: 220,
      meta: liveColumnMeta(DEVICE_COLUMNS.status, {
        label: 'On This Device',
        filter: options ? { options: options.status, title: 'Status' } : { options: [], pending: true },
        gridCell: ({ row }: Cell) => (
          <DataTable.Cell
            tag={<MemberStatusTag member={memberOf(row.original)} />}
            secondary={clearedLine(memberOf(row.original))}
          />
        ),
      }),
    },
    {
      id: DEVICE_COLUMNS.joined.id,
      header: DEVICE_COLUMNS.joined.header,
      cell: ({ row }: Cell) => (
        <TruncateText>{row.original.member ? formatDateTime(row.original.member.joinedAt) : ''}</TruncateText>
      ),
      enableSorting: false,
      size: 200,
      meta: liveColumnMeta(DEVICE_COLUMNS.joined, {
        label: 'Joined',
        gridCell: ({ row }: Cell) => (
          <DataTable.Cell text={row.original.member ? formatDateTime(row.original.member.joinedAt) : ''} />
        ),
      }),
    },
    {
      id: DEVICE_COLUMNS.actions.id,
      cell: ({ row }: Cell) => (
        <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
          {renderActions(row.original, false)}
        </div>
      ),
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(DEVICE_COLUMNS.actions, {
        gridKind: 'action',
        gridCell: ({ row }: Cell) => (
          <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
            {renderActions(row.original, true)}
          </div>
        ),
      }),
    },
    {
      id: DEVICE_COLUMNS.mingo.id,
      cell: ({ row }: Cell) => <MingoCell row={row.original} />,
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(DEVICE_COLUMNS.mingo, {
        gridKind: 'action',
        gridCell: ({ row }: Cell) => <MingoCell row={row.original} grid />,
      }),
    },
    {
      id: DEVICE_COLUMNS.open.id,
      cell: ({ row }: Cell) => <OpenRowButton label="Open in new tab" onClick={openIncident(row.original)} />,
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(DEVICE_COLUMNS.open, {
        gridKind: 'action',
        gridCell: ({ row }: Cell) => (
          <OpenRowButton grid label="Open in new tab" onClick={openIncident(row.original)} />
        ),
      }),
    },
  ];
}
