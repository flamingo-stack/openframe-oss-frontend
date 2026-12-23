'use client';

import { AgentMark } from '@flamingo-stack/openframe-frontend-core/components';
import {
  AlertTriangleIcon,
  ClockIcon,
  Hierarchy02Icon,
  KeyIcon,
  LaptopIcon,
  MonitorIcon,
  UserCheckIcon,
  UserIcon,
  UserSettingsIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  DataTable,
  type DataTableFilterOption,
  type DataTableSettings,
  FloatingTooltip,
  GRID_MIN_WIDTH,
  type Row,
  Tag,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { AuditActorType } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatDateTime } from '@/lib/format-date';
import { AUDIT_ACTOR_TYPE_LABELS, AUDIT_OUTCOME_LABELS, AUDIT_OUTCOME_TAG_VARIANT } from '../lib/audit-actor';
import { AUDIT_COLUMN_TITLES, type AuditFilterColumn } from '../lib/audit-filters';
import type { AuditRow } from '../lib/audit-row';

/**
 * The viewer's column layout (shown, hidden, order, widths) is kept in the browser under this key, and the gear's
 * "Reset to default" puts the designed one back (8 of the 14 columns start hidden).
 */
export const AUDIT_LOG_TABLE_SETTINGS: DataTableSettings = { storageKey: 'audit-log', resetToDefault: true };

/** The header tooltips (PM, design doc thread, 8 Dec). */
export const AUDIT_COLUMN_HINTS = {
  time: 'When it happened. Use it to see what came before and after.',
  actor: 'Who did it: a person, Mingo or Fae for a person, an API key, a device or the system.',
  action: "What was done. Filter by the action's name.",
  target: 'What it was done to: a device, a script, a user, a ticket.',
  customer: 'The customer it concerns, or your own organization.',
  outcome: 'How it ended: Success, Failure, or Refused when someone said no.',
} as const;

export const HAS_FAILURES_HINT =
  'Has failures: something this action started failed or was refused. Open to see which.';
export const CHILD_EVENT_HINT = 'Started by another action. Open to see which.';

/** One funnel's filter, as the list hands it to the columns (loaded when the funnel opens). */
export interface AuditColumnFilter {
  options: DataTableFilterOption[];
  /** Its list is being read. */
  loading: boolean;
  /** The dropdown opened or closed: an opening asks for the list. */
  onOpenChange: (open: boolean) => void;
}

interface AuditColumnsInput {
  /** The funnels; `null` in the loading form (the funnels drawn, inert). */
  filters: Partial<Record<AuditFilterColumn, AuditColumnFilter>> | null;
  /**
   * A place's funnel columns (`AuditListPlace.columns`): Time and these, in the log's order, and none of the gear's
   * hidden ones (a place's table has no gear). Absent: the whole log's columns.
   */
  columns?: readonly AuditFilterColumn[];
}

/**
 * The search of the long lists (actions, customers), in the column's dropdown and in the narrow layout's filter sheet
 * alike: it matches the option's name.
 */
export const AUDIT_FILTER_SEARCH: Partial<Record<AuditFilterColumn, { placeholder: string }>> = {
  action: { placeholder: 'Search for Action' },
  customer: { placeholder: 'Search for Customer' },
};

/** A funnel column's `meta.filter`: loaded on opening; in the loading form, pending (drawn, inert). */
function columnFilter(input: AuditColumnsInput, column: AuditFilterColumn, placement?: 'bottom-end') {
  const search = AUDIT_FILTER_SEARCH[column];
  const filter = input.filters?.[column];
  if (!filter) return { options: [], pending: true, ...(placement && { placement }) };
  return {
    options: filter.options,
    loadOnOpen: true,
    loading: filter.loading,
    onOpenChange: filter.onOpenChange,
    ...(search && { search }),
    ...(placement && { placement }),
  };
}

const ICON_CLASS = 'size-5';

/** The actor's icon, by type: Mingo's and Fae's marks, a person, a key, a device, a schedule, staff, a tool's account. */
function actorIcon(actorType: AuditActorType | null | undefined): ReactNode {
  switch (actorType) {
    case AuditActorType.MINGO:
      return <AgentMark agent="mingo" className={ICON_CLASS} />;
    case AuditActorType.FAE:
      return <AgentMark agent="fae" className={ICON_CLASS} />;
    case AuditActorType.API_KEY:
      return <KeyIcon className={ICON_CLASS} />;
    case AuditActorType.END_USER:
      return <LaptopIcon className={ICON_CLASS} />;
    case AuditActorType.DEVICE:
      return <MonitorIcon className={ICON_CLASS} />;
    case AuditActorType.SYSTEM:
      return <ClockIcon className={ICON_CLASS} />;
    case AuditActorType.STAFF:
      return <UserCheckIcon className={ICON_CLASS} />;
    case AuditActorType.TOOL_ACCOUNT:
      return <UserSettingsIcon className={ICON_CLASS} />;
    case AuditActorType.USER:
      return <UserIcon className={ICON_CLASS} />;
    default:
      return null;
  }
}

/** A text cell; while the row is read, its bar. */
function textCell(value: string | null | undefined, loaded: boolean) {
  return <DataTable.Cell text={loaded ? (value ?? EMPTY_VALUE) : ''} />;
}

/**
 * The accountable person, after the actor type's icon: "Kai Novak via Mingo", the "via …" part in the secondary tone,
 * right after the name and cut after it; "—" when nothing is stored.
 */
function ActorCell({ row }: { row: AuditRow }) {
  const icon = actorIcon(row.actorType);
  const secondary = row.actor?.secondary;
  return (
    <DataTable.Cell
      leading={icon ? { type: 'icon', icon } : undefined}
      text={row.actor ? (row.actor.primary ?? EMPTY_VALUE) : ''}
      hugText
      tag={
        secondary ? (
          <TruncateText as="span" variant="h4" tone="secondary">
            {secondary}
          </TruncateText>
        ) : undefined
      }
    />
  );
}

/** A small mark with its own tooltip, named for a screen reader. */
function HintMark({ hint, children }: { hint: string; children: ReactNode }) {
  return (
    <FloatingTooltip as="span" content={hint} triggerClassName="flex shrink-0">
      <span role="img" aria-label={hint} className="flex">
        {children}
      </span>
    </FloatingTooltip>
  );
}

/**
 * The action's name; after it, on an event that started a chain holding a failure or a refusal, the warning triangle,
 * and on an event another one started (listed by a search or a filter), the child mark.
 */
function ActionCell({ row }: { row: AuditRow }) {
  const marks =
    row.hasFailures || row.isChild ? (
      <span className="flex items-center gap-[var(--spacing-system-xxs)]">
        {row.hasFailures && (
          <HintMark hint={HAS_FAILURES_HINT}>
            <AlertTriangleIcon className="size-4 text-ods-warning" />
          </HintMark>
        )}
        {row.isChild && (
          <HintMark hint={CHILD_EVENT_HINT}>
            <Hierarchy02Icon className="size-4 text-ods-text-secondary" />
          </HintMark>
        )}
      </span>
    ) : undefined;
  return <DataTable.Cell text={row.actionLabel ?? ''} hugText mark={marks} />;
}

function OutcomeCell({ row }: { row: AuditRow }) {
  if (!row.outcomeCode) return <DataTable.Cell tag={<Tag label="" />} />;
  const known = row.outcome;
  return (
    <DataTable.Cell
      tag={
        <Tag
          label={known ? AUDIT_OUTCOME_LABELS[known] : row.outcomeCode}
          variant={known ? AUDIT_OUTCOME_TAG_VARIANT[known] : 'grey'}
        />
      }
    />
  );
}

type Cell = { row: Row<AuditRow> };

/** A row read from the server (a loading placeholder has nothing but its id). */
const loaded = (row: AuditRow) => row.eventId !== undefined;

/**
 * The audit list's columns, grid only, the loaded table and its loading form alike. Six shown by default (Time, Actor,
 * Action, Target, Customer, Outcome), each with its header tooltip; eight more in the gear's menu, hidden until the
 * viewer shows them (`defaultHidden`). Time and Action cannot be hidden. On a place (`columns`): Time and the place's
 * funnel columns only.
 */
export function auditLogColumns(input: AuditColumnsInput): ColumnDef<AuditRow>[] {
  const all = allAuditLogColumns(input);
  const { columns } = input;
  if (!columns) return all;
  return all.filter(column => column.id === 'time' || columns.includes(column.id as AuditFilterColumn));
}

function allAuditLogColumns(input: AuditColumnsInput): ColumnDef<AuditRow>[] {
  return [
    {
      id: 'time',
      header: 'Time',
      cell: ({ row }: Cell) =>
        textCell(row.original.occurredAt ? formatDateTime(row.original.occurredAt) : null, loaded(row.original)),
      enableSorting: false,
      enableHiding: false,
      size: 160,
      meta: { label: 'Time', hint: AUDIT_COLUMN_HINTS.time },
    },
    {
      id: 'actor',
      header: AUDIT_COLUMN_TITLES.actor,
      cell: ({ row }: Cell) => <ActorCell row={row.original} />,
      enableSorting: false,
      // 240px: "via Mingo" fits after a full name.
      size: 240,
      minSize: GRID_MIN_WIDTH.icon,
      meta: { label: AUDIT_COLUMN_TITLES.actor, hint: AUDIT_COLUMN_HINTS.actor, filter: columnFilter(input, 'actor') },
    },
    {
      id: 'action',
      header: AUDIT_COLUMN_TITLES.action,
      cell: ({ row }: Cell) => <ActionCell row={row.original} />,
      enableSorting: false,
      enableHiding: false,
      size: 280,
      meta: {
        label: AUDIT_COLUMN_TITLES.action,
        hint: AUDIT_COLUMN_HINTS.action,
        filter: columnFilter(input, 'action'),
      },
    },
    {
      id: 'target',
      header: AUDIT_COLUMN_TITLES.target,
      cell: ({ row }: Cell) => textCell(row.original.target, loaded(row.original)),
      enableSorting: false,
      size: 220,
      meta: {
        label: AUDIT_COLUMN_TITLES.target,
        hint: AUDIT_COLUMN_HINTS.target,
        filter: columnFilter(input, 'target'),
      },
    },
    {
      id: 'customer',
      header: AUDIT_COLUMN_TITLES.customer,
      cell: ({ row }: Cell) => textCell(row.original.customer, loaded(row.original)),
      enableSorting: false,
      size: 220,
      meta: {
        label: AUDIT_COLUMN_TITLES.customer,
        hint: AUDIT_COLUMN_HINTS.customer,
        filter: columnFilter(input, 'customer'),
      },
    },
    {
      id: 'outcome',
      header: AUDIT_COLUMN_TITLES.outcome,
      cell: ({ row }: Cell) => <OutcomeCell row={row.original} />,
      enableSorting: false,
      size: 140,
      meta: {
        label: AUDIT_COLUMN_TITLES.outcome,
        hint: AUDIT_COLUMN_HINTS.outcome,
        // The last funnel column: its dropdown opens to the left, so it never flips at the table's edge.
        filter: columnFilter(input, 'outcome', 'bottom-end'),
      },
    },
    hiddenColumn('actorType', 'Actor type', 160, row =>
      row.actorTypeCode ? (presentationFor(AUDIT_ACTOR_TYPE_LABELS, row.actorTypeCode) ?? row.actorTypeCode) : null,
    ),
    hiddenColumn('email', 'Email', 220, row => row.actorEmail),
    hiddenColumn('device', 'Device', 200, row => row.device),
    hiddenColumn('ipAddress', 'IP address', 160, row => row.sourceIp),
    hiddenColumn('tool', 'Tool', 140, row => row.originTool),
    hiddenColumn('actionCode', 'Action code', 220, row => row.action),
    hiddenColumn('requestId', 'Request ID', 240, row => row.correlationId),
    hiddenColumn('eventId', 'Event ID', 240, row => row.eventId),
  ];
}

/** A plain text column the gear's menu lists, hidden until the viewer shows it. */
function hiddenColumn(
  id: string,
  label: string,
  size: number,
  value: (row: AuditRow) => string | null | undefined,
): ColumnDef<AuditRow> {
  return {
    id,
    header: label,
    cell: ({ row }: Cell) => textCell(value(row.original), loaded(row.original)),
    enableSorting: false,
    size,
    meta: { label, defaultHidden: true },
  };
}
