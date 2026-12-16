'use client';

import { renderDeviceTypeIcon } from '@flamingo-stack/openframe-frontend-core/components/features';
import { Ellipsis01Icon, MonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  type ColumnDef,
  DataTable,
  GRID_ACTION_COLUMN_SIZE,
  type Row,
  Tag,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import { MEMBER_STATE_LABELS, MEMBER_STATE_VARIANT } from './incident-member-labels';
import type { IncidentGroupMember } from './insight-group-member-fields';

export const COLUMNS_LAYOUT = {
  device: { id: 'device', header: 'Device', width: 'flex-1 min-w-0' },
  threshold: { id: 'threshold', header: 'Threshold', width: 'w-56 shrink-0', hideAt: 'md' },
  joined: { id: 'joined', header: 'Joined', width: 'w-48 shrink-0', hideAt: 'lg' },
  status: { id: 'status', header: 'Status', width: 'w-48 shrink-0' },
  actions: { id: 'actions', width: 'w-14 shrink-0' },
} satisfies Record<string, TableSkeletonColumn>;

type Cell = { row: Row<IncidentGroupMember> };

export interface FunnelOption {
  id: string;
  label: string;
  value: string;
  count: number;
}

export const GRID_ACTIONS_TRIGGER = (
  <Button
    variant="transparent"
    size="icon"
    leftIcon={<Ellipsis01Icon className="size-5" />}
    aria-label="Device actions"
  />
);

function DeviceCell({ member }: { member: IncidentGroupMember }) {
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <span className="flex size-5 shrink-0 items-center justify-center text-ods-text-secondary">
        {renderDeviceTypeIcon(member.deviceType ?? undefined, 'size-5') ?? <MonitorIcon className="size-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <TruncateText>{member.deviceName ?? ''}</TruncateText>
      </div>
    </div>
  );
}

export function MemberStatusTag({ member }: { member: IncidentGroupMember }) {
  if (!member.state) return <Tag label={member.status ?? ''} variant="grey" loading={!member.status} />;
  return <Tag label={MEMBER_STATE_LABELS[member.state]} variant={MEMBER_STATE_VARIANT[member.state]} />;
}

export function clearedLine(member: IncidentGroupMember): string | undefined {
  return member.state === 'CLEARED' && member.clearedAt ? `Clean since ${formatDateTime(member.clearedAt)}` : undefined;
}

interface ColumnsInput {
  statusOptions: FunnelOption[] | null;
  renderActions: (member: IncidentGroupMember, grid: boolean) => ReactNode;
}

export function affectedColumns({ statusOptions, renderActions }: ColumnsInput): ColumnDef<IncidentGroupMember>[] {
  return [
    {
      id: COLUMNS_LAYOUT.device.id,
      header: COLUMNS_LAYOUT.device.header,
      cell: ({ row }: Cell) => <DeviceCell member={row.original} />,
      enableSorting: false,
      size: 320,
      meta: liveColumnMeta(COLUMNS_LAYOUT.device),
    },
    {
      id: COLUMNS_LAYOUT.threshold.id,
      header: COLUMNS_LAYOUT.threshold.header,
      cell: ({ row }: Cell) => (
        <DataTable.Cell text={row.original.threshold ?? EMPTY_VALUE} secondary={row.original.appliesTo ?? undefined} />
      ),
      enableSorting: false,
      size: 240,
      meta: liveColumnMeta(COLUMNS_LAYOUT.threshold, { gridSecondLine: true }),
    },
    {
      id: COLUMNS_LAYOUT.joined.id,
      header: COLUMNS_LAYOUT.joined.header,
      cell: ({ row }: Cell) => (
        <DataTable.Cell text={row.original.joinedAt ? formatDateTime(row.original.joinedAt) : ''} />
      ),
      enableSorting: false,
      size: 200,
      meta: liveColumnMeta(COLUMNS_LAYOUT.joined),
    },
    {
      id: COLUMNS_LAYOUT.status.id,
      accessorFn: (member: IncidentGroupMember) => member.state,
      header: COLUMNS_LAYOUT.status.header,
      cell: ({ row }: Cell) => (
        <DataTable.Cell tag={<MemberStatusTag member={row.original} />} secondary={clearedLine(row.original)} />
      ),
      enableSorting: false,
      size: 200,
      meta: liveColumnMeta(COLUMNS_LAYOUT.status, {
        filter: statusOptions
          ? { options: statusOptions, placement: 'bottom-end' as const }
          : { options: [], pending: true as const },
      }),
    },
    {
      id: COLUMNS_LAYOUT.actions.id,
      cell: ({ row }: Cell) => (
        <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
          {renderActions(row.original, false)}
        </div>
      ),
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(COLUMNS_LAYOUT.actions, {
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
