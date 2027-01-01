/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import { ToolBadge } from '@flamingo-stack/openframe-frontend-core';
import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  getDeviceName,
  LOG_COLUMN_WIDTHS,
  logSourceLabels,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { ArrowRightUpIcon, CheckCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  type ColumnDef,
  DataTable,
  GRID_ACTION_COLUMN_SIZE,
  type Row,
  Tag,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { normalizeToolTypeWithFallback } from '@flamingo-stack/openframe-frontend-core/utils';
import { usePathname, useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { oneLineEmptyState } from '@/app/components/shared/empty-state';
import { loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import { openInNewTab } from '@/lib/open-in-new-tab';
import { routes } from '@/lib/routes';
import { useLogs } from '../../logs-page/hooks/use-logs';
import type { LogEntry } from '../../logs-page/types/log.types';
import { onboardingHintUrl } from '../onboarding-coach-marks';

interface LogRow {
  id: string;
  logId: string;
  timestamp: string;
  status: { label: string; variant: 'success' | 'warning' | 'error' | 'grey' | 'critical' };
  toolType: ReturnType<typeof normalizeToolTypeWithFallback>;
  device: { name: string; organization: string };
  summary: string;
  original: LogEntry;
}

function severityVariant(severity: string): LogRow['status']['variant'] {
  switch (severity) {
    case 'ERROR':
      return 'error';
    case 'WARNING':
      return 'warning';
    case 'INFO':
      return 'grey';
    case 'CRITICAL':
      return 'critical';
    default:
      return 'success';
  }
}

const logDetailsUrl = (log: LogEntry): string =>
  routes.logs.details(log.toolEventId, {
    ingestDay: log.ingestDay,
    toolType: log.toolType,
    eventType: log.eventType,
    timestamp: log.timestamp,
  });

/** Where a log came from: the device over its customer; a bar on each line while the row is read. */
function LogSourceCell({ device }: { device: LogRow['device'] | undefined }) {
  const loading = useLoadingScope();
  const { deviceName, organization } = device ? logSourceLabels(device) : { deviceName: '', organization: '' };
  return (
    <div className="flex min-h-[60px] flex-col justify-center gap-1 py-2">
      {loading && !device ? (
        <>
          <TextLineSkeleton type="h4" className="w-3/4" />
          <TextLineSkeleton type="h6" className="w-1/2" />
        </>
      ) : (
        <>
          {deviceName && <TruncateText>{deviceName}</TruncateText>}
          {organization && (
            <TruncateText variant="h6" tone="secondary">
              {organization}
            </TruncateText>
          )}
        </>
      )}
    </div>
  );
}

/** A grid cell's one line: a text and, after it, what the card cell says on its second line. A bar on a loading row. */
function LogGridText({ text, secondary }: { text: string | undefined; secondary?: string }) {
  const loading = useLoadingScope();
  if (loading || text === undefined) return <DataTable.Cell text="" />;
  return <DataTable.Cell text={text} secondary={secondary} />;
}

/** Where a log came from, on the grid's one line: the device, its customer after it. */
function LogSourceGridCell({ device }: { device: LogRow['device'] | undefined }) {
  const { deviceName, organization } = device ? logSourceLabels(device) : { deviceName: undefined, organization: '' };
  return <LogGridText text={deviceName} secondary={organization || undefined} />;
}

/**
 * Opens the log's page in a new tab. Static chrome: drawn real while the row is read, and inert. `grid`: its form in
 * the grid table's action column, the 40px button with no border or fill of its own (the column is its box).
 */
function OpenLogButton({ log, grid = false }: { log: LogEntry | undefined; grid?: boolean }) {
  const loading = useLoadingScope();
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <Button
        onClick={loading || !log ? undefined : openInNewTab(logDetailsUrl(log))}
        variant={grid ? 'transparent' : 'outline'}
        size="icon"
        leftIcon={<ArrowRightUpIcon className="h-5 w-5" />}
        aria-label="Open log in new tab"
        className={grid ? 'size-10 border-0 md:size-10' : 'bg-ods-card'}
        disabled={loading}
      />
    </div>
  );
}

/** How many logs the preview shows: the list's limit, which its loading table draws in full. */
const LOG_PREVIEW_LIMIT = 3;

/**
 * Inner body of the "Logging" onboarding step — an activity-trail preview. It pulls
 * the first three real logs ({@link ../../logs-page/hooks/use-logs}) into a compact
 * read-only table that mirrors the full logs table, then links to the logs page with
 * the coach-mark hint.
 */
export function LoggingStep({
  onComplete,
  onCompleteBackground,
  completed,
  completing,
}: {
  onComplete?: () => void;
  onCompleteBackground?: () => void;
  completed?: boolean;
  completing?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { logs, isLoading: logsLoading } = useLogs();
  // The grid table, behind the app's one table flag; card rows while it is off. Until the flag is answered the table
  // is loading: one layout is never drawn and then replaced by the other.
  const tableGate = useTableGridGate();
  const isLoading = logsLoading || tableGate === 'loading';
  const layout = tableLayoutFor(tableGate);

  const rows: LogRow[] = useMemo(
    () =>
      logs.slice(0, LOG_PREVIEW_LIMIT).map(log => ({
        id: log.toolEventId,
        logId: log.toolEventId,
        timestamp: formatDateTime(log.timestamp),
        status: { label: log.severity, variant: severityVariant(log.severity) },
        toolType: normalizeToolTypeWithFallback(log.toolType),
        device: {
          name: getDeviceName(log.device) || log.hostname || log.deviceId || EMPTY_VALUE,
          organization: log.device?.organization || log.organizationName || EMPTY_VALUE,
        },
        summary: log.summary || 'No summary available',
        original: log,
      })),
    [logs],
  );

  // Beside the card layout's `meta.width` each data column states what the grid layout reads: a `size`, a one-line
  // `gridCell` where the card cell has two lines, a `label`.
  const columns = useMemo<ColumnDef<LogRow>[]>(
    () => [
      {
        accessorKey: 'logId',
        header: 'Log ID',
        enableSorting: false,
        size: 320,
        meta: {
          width: 'w-[160px]',
          label: 'Log ID',
          gridCell: ({ row }: { row: Row<LogRow> }) => (
            <LogGridText text={row.original.timestamp} secondary={row.original.logId} />
          ),
        },
        cell: ({ row }: { row: Row<LogRow> }) => (
          <div className="flex shrink-0 flex-col justify-center">
            <TruncateText>{row.original.timestamp}</TruncateText>
            <TruncateText variant="h6" tone="secondary">
              {row.original.logId}
            </TruncateText>
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        enableSorting: false,
        size: 120,
        meta: {
          width: 'w-[96px]',
          label: 'Status',
          gridCell: ({ row }: { row: Row<LogRow> }) => (
            <DataTable.Cell
              tag={
                <Tag
                  label={row.original.status?.label}
                  variant={row.original.status?.variant}
                  loading={!row.original.status}
                />
              }
            />
          ),
        },
        cell: ({ row }: { row: Row<LogRow> }) => (
          <div className="shrink-0">
            {/* A placeholder row (the table's loading form) has no status: the tag draws its loading form. */}
            <Tag
              label={row.original.status?.label}
              variant={row.original.status?.variant}
              loading={!row.original.status}
            />
          </div>
        ),
      },
      {
        accessorKey: 'tool',
        header: 'Tool',
        enableSorting: false,
        // One line already: the grid draws the same cell.
        size: 160,
        meta: { width: LOG_COLUMN_WIDTHS.tool, hideAt: 'md', label: 'Tool' },
        cell: ({ row }: { row: Row<LogRow> }) => (
          <ToolBadge toolType={row.original.toolType} iconClassName="h-4 w-4 content-md:h-6 content-md:w-6" />
        ),
      },
      {
        accessorKey: 'source',
        header: 'Source',
        enableSorting: false,
        size: 280,
        meta: {
          width: 'w-[240px]',
          hideAt: 'md',
          label: 'Source',
          gridCell: ({ row }: { row: Row<LogRow> }) => <LogSourceGridCell device={row.original.device} />,
        },
        cell: ({ row }: { row: Row<LogRow> }) => <LogSourceCell device={row.original.device} />,
      },
      {
        accessorKey: 'description',
        header: 'Log Details',
        enableSorting: false,
        size: 400,
        meta: {
          width: 'flex-1',
          hideAt: 'lg',
          label: 'Log details',
          gridCell: ({ row }: { row: Row<LogRow> }) => <LogGridText text={row.original.summary} />,
        },
        cell: ({ row }: { row: Row<LogRow> }) => (
          <TruncateText lines={2} variant="h6" tone="secondary">
            {row.original.summary}
          </TruncateText>
        ),
      },
      {
        id: 'open',
        enableSorting: false,
        // The grid's action column, kept by hand: `actionColumn()` would drop the card layout's `hideAt`. Never hidden,
        // as `actionColumn()` states it.
        enableHiding: false,
        size: GRID_ACTION_COLUMN_SIZE,
        meta: {
          width: 'w-12 shrink-0 flex-none',
          hideAt: 'md',
          align: 'right',
          gridKind: 'action',
          gridCell: ({ row }: { row: Row<LogRow> }) => <OpenLogButton log={row.original.original} grid />,
        },
        cell: ({ row }: { row: Row<LogRow> }) => <OpenLogButton log={row.original.original} />,
      },
    ],
    [],
  );

  // While loading the table holds the preview's rows as placeholders, drawn with the real cells (`loadingCells`):
  // every part of a row draws its own loading form, so a loading row is the loaded row's own layout.
  const loadingRows = useMemo(
    () => (isLoading ? loadingPlaceholderRows<LogRow>(LOG_PREVIEW_LIMIT) : null),
    [isLoading],
  );

  const table = useDataTable<LogRow>({
    data: loadingRows ?? rows,
    columns,
    getRowId: (row: LogRow) => row.id,
    enableSorting: false,
  });

  return (
    <div className="flex w-full flex-col gap-[var(--spacing-system-l)]">
      <p className="text-ods-text-primary text-h4">
        Logs give you a full activity trail across your workspace. See what happened, when, and who did it: device
        actions, script runs, ticket changes, and team activity. Nothing goes off the record.
      </p>
      <p className="text-ods-text-primary text-h4">Here's what activity looks like once things start happening:</p>

      {/* A three-row preview inside a tour step: the grid has no settings gear and keeps its natural height. */}
      <DataTable table={table} layout={layout}>
        {/* The grid's count sits above the table; the card header carries its own (`rightSlot`). */}
        {layout === 'grid' && (
          <DataTable.Meta>
            <DataTable.RowCount loading={isLoading} />
          </DataTable.Meta>
        )}
        <DataTable.Header rightSlot={<DataTable.RowCount loading={isLoading} />} loading={isLoading} />
        <DataTable.Body
          loading={isLoading}
          loadingCells={isLoading}
          skeletonRows={LOG_PREVIEW_LIMIT}
          emptyState={oneLineEmptyState('No activity yet. Actions across your workspace will show up here.')}
          rowClassName="mb-1"
        />
      </DataTable>

      {/* Footer: Mark as Complete + View Logs */}
      <div className="flex w-full flex-col gap-[var(--spacing-system-m)] content-md:flex-row content-md:items-center">
        <div className="hidden flex-1 content-md:block" />
        <div className="hidden flex-1 content-md:block" />
        {!completed ? (
          <Button
            variant="outline"
            leftIcon={<CheckCircleIcon className="size-5" />}
            onClick={() => onComplete?.()}
            loading={completing}
            disabled={completing}
            className="w-full content-md:flex-1"
          >
            Mark as Complete
          </Button>
        ) : (
          // Keep the completed step's primary button its own width — don't let it
          // stretch into the removed "Mark as Complete" slot.
          <div className="hidden content-md:block content-md:flex-1" aria-hidden />
        )}
        <Button
          variant="accent"
          onClick={() => {
            // Opening Logs from onboarding completes the step in the background
            // (if not already done) — no spinner, navigation is the feedback.
            if (!completed) onCompleteBackground?.();
            router.push(onboardingHintUrl('/logs-page', 'logs', pathname));
          }}
          className="w-full content-md:flex-1"
        >
          View Logs
        </Button>
      </div>
    </div>
  );
}
