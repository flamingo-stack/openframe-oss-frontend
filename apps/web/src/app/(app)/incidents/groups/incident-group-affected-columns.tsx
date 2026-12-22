'use client';

import { renderDeviceTypeIcon } from '@flamingo-stack/openframe-frontend-core/components/features';
import { MonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  DataTable,
  GRID_ACTION_COLUMN_SIZE,
  type Row,
  Tag,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import type { incidentGroupAffected_attackTechnique$data } from '@/__generated__/incidentGroupAffected_attackTechnique.graphql';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { ValueText } from '@/app/components/shared/value-text';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import { openInNewTab } from '@/lib/open-in-new-tab';
import { AffectedTypeIcon } from './incident-affected-entity';
import { MEMBER_STATE_LABELS, MEMBER_STATE_VARIANT, type MemberStatusOption } from './incident-member-labels';
import { type IncidentGroupMember, isDeviceMember, memberName } from './insight-group-member-fields';

export const COLUMNS_LAYOUT = {
  device: { id: 'device', header: 'Device', width: 'flex-1 min-w-0' },
  threshold: { id: 'threshold', header: 'Threshold', width: 'w-56 shrink-0', hideAt: 'md' },
  technique: { id: 'technique', header: 'MITRE ATT&CK', width: 'w-64 shrink-0', hideAt: 'xl' },
  joined: { id: 'joined', header: 'Joined', width: 'w-48 shrink-0', hideAt: 'lg' },
  status: { id: 'status', header: 'Status', width: 'w-48 shrink-0' },
  actions: { id: 'actions', width: 'w-14 shrink-0' },
} satisfies Record<string, TableSkeletonColumn>;

export interface AffectedIncidentMember extends IncidentGroupMember {
  attackTechnique: incidentGroupAffected_attackTechnique$data['attackTechnique'];
}

type Cell = { row: Row<AffectedIncidentMember> };

/**
 * The member's icon: a device's own kind (laptop, server) where its machine is read, another entity's type icon. With
 * the entity known the type is the finding's, never assumed.
 */
function memberIcon(member: IncidentGroupMember) {
  if (member.entity && !isDeviceMember(member)) return <AffectedTypeIcon type={member.entity.type} />;
  return renderDeviceTypeIcon(member.deviceType ?? undefined, 'size-5') ?? <MonitorIcon className="size-5" />;
}

function DeviceCell({ member }: { member: IncidentGroupMember }) {
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <span className="flex size-5 shrink-0 items-center justify-center text-ods-text-secondary">
        {memberIcon(member)}
      </span>
      <div className="min-w-0 flex-1">
        <TruncateText>{memberName(member)}</TruncateText>
      </div>
    </div>
  );
}

/** Opens the technique's page in a new tab. A button: the row is itself a link, and an `<a>` cannot sit inside one. */
function TechniqueCell({ technique }: { technique: AffectedIncidentMember['attackTechnique'] }) {
  if (!technique) return <ValueText value={null} />;
  return (
    <button
      data-no-row-click
      type="button"
      onClick={openInNewTab(technique.url)}
      className="pointer-events-auto min-w-0 text-left"
    >
      <TruncateText className="text-ods-accent underline">{`${technique.id} · ${technique.name}`}</TruncateText>
    </button>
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
  statusOptions: MemberStatusOption[] | null;
  /** `incident-affected`: a row is any entity the incident affects, so the first column is its name, not a device. */
  affected: boolean;
  renderActions: (member: IncidentGroupMember, grid: boolean) => ReactNode;
}

export function affectedColumns({
  statusOptions,
  affected,
  renderActions,
}: ColumnsInput): ColumnDef<AffectedIncidentMember>[] {
  return [
    {
      id: COLUMNS_LAYOUT.device.id,
      header: affected ? 'Name' : COLUMNS_LAYOUT.device.header,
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
      id: COLUMNS_LAYOUT.technique.id,
      header: COLUMNS_LAYOUT.technique.header,
      cell: ({ row }: Cell) => <TechniqueCell technique={row.original.attackTechnique} />,
      enableSorting: false,
      size: 320,
      meta: liveColumnMeta(COLUMNS_LAYOUT.technique),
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
