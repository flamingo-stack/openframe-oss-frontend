'use client';

import { Ellipsis01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  type ColumnDef,
  DataTable,
  GRID_ACTION_COLUMN_SIZE,
  type Row,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { formatDateTime } from '@/lib/format-date';
import { IncidentSeverityTag } from '../components/incident-tags';
import { INCIDENT_TYPE_LABELS, labelOf } from '../utils/incident-labels';
import { clearedLine, type FunnelOption, MemberStatusTag } from './incident-group-affected-columns';
import type { IncidentGroupMember } from './insight-group-member-fields';

/** One incident on one device: the incident's name and the device's own finding in it. */
export interface DeviceIncidentRow {
  member: IncidentGroupMember;
  title: string;
  type: string;
  severity: string;
  /** The raw `InsightGroup.insightGroupId`; null for a finding no incident has taken in. */
  insightGroupId: string | null;
}

export const DEVICE_COLUMNS = {
  incident: { id: 'incident', header: 'Incident', width: 'flex-1 min-w-0' },
  severity: { id: 'severity', header: 'Severity', width: 'w-[96px] content-md:w-[120px]' },
  status: { id: 'status', header: 'On This Device', width: 'w-48 shrink-0' },
  joined: { id: 'joined', header: 'Joined', width: 'w-48 shrink-0', hideAt: 'lg' },
  actions: { id: 'actions', width: 'w-14 shrink-0' },
} satisfies Record<string, TableSkeletonColumn>;

export const INCIDENT_ACTIONS_TRIGGER = (
  <Button
    variant="transparent"
    size="icon"
    leftIcon={<Ellipsis01Icon className="size-5" />}
    aria-label="Incident actions"
  />
);

/** A row while it is read is an id and nothing else (`loadingPlaceholderRows`): every field may be absent. */
type Cell = { row: Row<DeviceIncidentRow> };

const typeText = (row: DeviceIncidentRow) => (row.type ? labelOf(INCIDENT_TYPE_LABELS, row.type) : '');
const memberOf = (row: DeviceIncidentRow) => row.member ?? ({} as IncidentGroupMember);

interface DeviceColumnsInput {
  /** The Status funnel's options; `null` while loading (the funnel is pending). */
  statusOptions: FunnelOption[] | null;
  renderActions: (row: DeviceIncidentRow, grid: boolean) => ReactNode;
}

export function deviceIncidentColumns({
  statusOptions,
  renderActions,
}: DeviceColumnsInput): ColumnDef<DeviceIncidentRow>[] {
  return [
    {
      id: DEVICE_COLUMNS.incident.id,
      header: DEVICE_COLUMNS.incident.header,
      cell: ({ row }: Cell) => (
        <div className="flex min-w-0 flex-col justify-center gap-[var(--spacing-system-xxs)]">
          <TruncateText>{row.original.title ?? ''}</TruncateText>
          <TruncateText variant="h6" tone="secondary">
            {typeText(row.original)}
          </TruncateText>
        </div>
      ),
      enableSorting: false,
      size: 360,
      meta: liveColumnMeta(DEVICE_COLUMNS.incident, {
        label: 'Incident',
        gridCell: ({ row }: Cell) => (
          <DataTable.Cell text={row.original.title ?? ''} secondary={typeText(row.original) || undefined} />
        ),
      }),
    },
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
        filter: statusOptions ? { options: statusOptions, title: 'Status' } : { options: [], pending: true },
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
  ];
}
