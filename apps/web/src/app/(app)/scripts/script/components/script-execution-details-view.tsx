'use client';

import { NotFoundError, PageLayout } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ExecutionSourceBadge,
  ExecutionStatusCell,
  getDeviceName,
  ScriptExecutionResult,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { Copy01Icon, MonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ColumnParent, useColumnParents } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { type PageActionButton, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useEffect } from 'react';
import { fetchQuery, useLazyLoadQuery, useRelayEnvironment } from 'react-relay';
import type { scriptExecutionDetailRelayQuery as ScriptExecutionDetailQueryType } from '@/__generated__/scriptExecutionDetailRelayQuery.graphql';
import { noop, useRetryKey } from '@/app/components/shared';
import { DETAIL_CELL_CLASS, DETAIL_CELL_GAP_CLASS } from '@/app/components/shared/detail-cell';
import { InfoCell } from '@/app/components/shared/info-cell';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { ExecutionSource, ScriptExecutionStatus } from '@/generated/schema-enums';
import { scriptExecutionDetailRelayQuery } from '@/graphql/scripts/script-execution-detail-relay';
import { displayValue, EMPTY_VALUE, isEmptyValue } from '@/lib/empty-value';
import { formatDateTime, formatDateTimeInZone, formatTimeZone, viewerTimeZone } from '@/lib/format-date';
import { formatCount } from '@/lib/format-number';
import { ensureGlobalIdForType } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import { InitiatorIdentity, toInitiator } from '../../shared/components/initiator-identity';
import { useCancelExecution } from '../../shared/hooks/use-cancel-execution';
import {
  executionFailureReasonLabel,
  executionOutput,
  executionStatusLabel,
  initiatorName,
  isExecutionInFlight,
  privilegeLevelLabel,
} from '../../shared/utils/execution-helpers';
import { ExecutionFailureNotice } from './execution-failure-notice';
import { scriptColumnParent } from './script-column-parent';

interface ScriptExecutionDetailsViewProps {
  executionId: string;
}

/** The page's title: the header's crumb too, an execution that could not be read included (CU-17tkuw6egnj). */
export const EXECUTION_DETAILS_TITLE = 'Script Execution Details';

/** The page's frame, its failed state's too. */
const PAGE_CLASS = 'px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

/** How often an in-flight execution is re-fetched so its status/output stay live. */
const IN_FLIGHT_POLL_INTERVAL_MS = 5000;

type ExecutionNode = NonNullable<ScriptExecutionDetailQueryType['response']['node']>;

/**
 * The run's script, on its Executions tab. `scriptId` is the raw DB id, but Script Details resolves its `?id=` through
 * `node(id:)`.
 */
function scriptExecutionsRoute(scriptId: string): string {
  return routes.scripts.details(ensureGlobalIdForType('Script', scriptId), { tab: 'executions' });
}

/**
 * The level above the execution in the header's breadcrumbs: its script, by name (the script page's own title when the
 * run has none). A bar while the execution is read (`null`: its script is not known yet); none for a run whose script
 * is gone. An execution that is not there never gets here: its page registers no level (CU-17tkuw6egnj).
 */
function executionColumnParents(execution: ExecutionNode | null): ColumnParent[] {
  if (!execution) return [scriptColumnParent(routes.scripts.list, undefined)];
  if (!execution.scriptId) return [];
  return [scriptColumnParent(scriptExecutionsRoute(execution.scriptId), { name: execution.scriptName })];
}

/**
 * A value-over-label cell: the shared {@link InfoCell}, which draws a text value as a bar in a loading scope and a
 * non-text value in its own scope, where it switches itself.
 */
function DetailCell({
  value,
  label,
  icon,
  labelSkeletonWidth,
}: {
  value: ReactNode;
  label: string;
  icon?: ReactNode;
  /** The label is read too: while loading it is a bar of this width. */
  labelSkeletonWidth?: string;
}) {
  return (
    <div className={DETAIL_CELL_CLASS}>
      <InfoCell
        value={value}
        label={label}
        icon={icon}
        labelSkeletonWidth={labelSkeletonWidth}
        className={DETAIL_CELL_GAP_CLASS}
      />
    </div>
  );
}

const ROW_CLASS = 'flex flex-wrap items-center gap-[var(--spacing-system-m)]';
const CARD_ROW_CLASS = `${ROW_CLASS} border-b border-ods-border p-[var(--spacing-system-m)]`;

/** Zone | Start | Finish — the two times share the second half, under Status | Execution Time. */
function TimingRow({
  zone,
  zoneLabel,
  start,
  finish,
}: {
  zone: string;
  zoneLabel: string;
  start: string;
  finish: string;
}) {
  return (
    <div className={CARD_ROW_CLASS}>
      <DetailCell value={zone} label={zoneLabel} />
      <div className={cn(ROW_CLASS, DETAIL_CELL_CLASS)}>
        <DetailCell value={start} label="Start Time" />
        <DetailCell value={finish} label="Finish Time" />
      </div>
    </div>
  );
}

/**
 * "Executed by": the person (linked to their page) and the chip of what dispatched the run. It switches itself: in a
 * loading scope the person draws its skeleton and the chip (shown only for a scheduled or assistant run) draws nothing.
 */
function ExecutedByValue({ execution }: { execution: ExecutionNode | null }) {
  const loading = useLoadingScope() || !execution;
  // The chip sits OUTSIDE the initiator link — inside it, clicking
  // "Mingo" would open the technician's employee page.
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xxs)]">
      <InitiatorIdentity initiator={toInitiator(execution?.initiator)} size="md" loading={loading} />
      {/* Only a scheduled or assistant run has a chip (a manual run, the common case, draws none). Drawn in the loading
          scope too, where it has no source and draws nothing: inline beside the name, so it moves nothing. */}
      <ExecutionSourceBadge source={execution?.source} />
    </div>
  );
}

/**
 * The execution's card. Without the execution (the page's Suspense fallback, in its loading scope) it draws itself:
 * the same rows and labels, every value a bar, the device icon and the avatar kept, the status a tag-shaped bar and
 * the result a bar over its real label. Both timing rows are drawn while loading: the device-clock row is left out
 * only for a device with no known zone.
 */
function ExecutionDetailsCard({ execution, isInFlight }: { execution: ExecutionNode | null; isInFlight: boolean }) {
  const loading = useLoadingScope() || !execution;
  const result = execution ? executionOutput(execution) : null;
  const org = execution?.machine?.organization?.name;
  // The device's current zone: the execution keeps none of its own.
  const deviceZone = execution?.machine?.timezone;
  const deviceZoneLabel = execution ? formatTimeZone(deviceZone, execution.dispatchedAt) : '';

  return (
    <div className="overflow-hidden rounded-[8px] border border-ods-border bg-ods-card">
      {/* Row 1 — the script; the privilege level and the exit code share the second half, as the times do below */}
      <div className={CARD_ROW_CLASS}>
        <DetailCell value={displayValue(execution?.scriptName)} label="Script Name" />
        <div className={cn(ROW_CLASS, DETAIL_CELL_CLASS)}>
          <DetailCell value={execution ? privilegeLevelLabel(execution.privilegeLevel) : ''} label="Privilege Level" />
          <DetailCell value={execution ? displayValue(execution.exitCode) : ''} label="Exit Code" />
        </div>
      </div>

      {/* Row 2 — identity */}
      <div className={CARD_ROW_CLASS}>
        <DetailCell
          value={execution ? getDeviceName(execution.machine) : ''}
          icon={<MonitorIcon className="size-6 shrink-0 text-ods-text-secondary" />}
          // The device's organization when it has one: read with the execution, so a bar while it loads.
          label={org || 'Device'}
          labelSkeletonWidth="w-24"
        />
        <DetailCell label="Executed by" value={<ExecutedByValue execution={execution} />} />
        <DetailCell
          label="Status"
          // No status while the execution is read: its tag draws its own skeleton in the cell's loading scope. A failed
          // run's reason sits beside the tag; what it means is the notice above the card.
          value={<ExecutionStatusCell status={execution?.status} failureReason={execution?.failureReason} />}
        />
        <DetailCell value={formatCount(execution?.executionTimeMs)} label="Execution Time (ms)" />
      </div>

      {/* Rows 3–4 — timing, on the device's clock and on the viewer's */}
      {(loading || !isEmptyValue(deviceZoneLabel)) && (
        <TimingRow
          zone={deviceZoneLabel}
          zoneLabel="Device Timezone"
          start={execution ? formatDateTimeInZone(execution.dispatchedAt, deviceZone) : ''}
          finish={execution ? formatDateTimeInZone(execution.finishedAt, deviceZone) : ''}
        />
      )}
      <TimingRow
        zone={execution ? formatTimeZone(viewerTimeZone(), execution.dispatchedAt) : ''}
        zoneLabel="Your Timezone"
        start={execution ? formatDateTime(execution.dispatchedAt) : ''}
        finish={execution ? formatDateTime(execution.finishedAt) : ''}
      />

      {/* Result — an in-flight execution with no output yet says so (the page
          polls, so the output streams in) instead of a dead-end "—". */}
      <ScriptExecutionResult result={result} inFlight={isInFlight} loading={loading} empty={EMPTY_VALUE} />
    </div>
  );
}

/**
 * The page around the execution: the constant title real, the subtitle (the execution UUID, read) `''` without it,
 * which the title block draws as a bar in the loading scope, and the card.
 */
function ExecutionDetailsPage({
  execution,
  isInFlight,
  onBack,
  actions,
}: {
  execution: ExecutionNode | null;
  isInFlight: boolean;
  onBack: () => void;
  actions: PageActionButton[];
}) {
  useColumnParents(executionColumnParents(execution));
  return (
    <PageLayout
      title={EXECUTION_DETAILS_TITLE}
      subtitle={execution?.executionId ?? ''}
      backButton={{ label: 'Back', onClick: onBack }}
      actions={actions}
      className={PAGE_CLASS}
    >
      <div className="flex flex-col gap-[var(--spacing-system-m)]">
        {/* A failed run's reason, what it means and what to do, above the facts: the first thing the page answers. */}
        <ExecutionFailureNotice failureReason={execution?.failureReason} />
        <ExecutionDetailsCard execution={execution} isInFlight={isInFlight} />
      </div>
    </PageLayout>
  );
}

function ScriptExecutionDetailsContent({ executionId }: ScriptExecutionDetailsViewProps) {
  const { copy } = useCopyToClipboard();
  const cancelRequires = usePermissionRequirement('SCRIPT_RUNS_MANAGE');
  const { cancelExecution, isCancelling } = useCancelExecution();
  const environment = useRelayEnvironment();
  const retryKey = useRetryKey();
  const { node: execution } = useLazyLoadQuery<ScriptExecutionDetailQueryType>(
    scriptExecutionDetailRelayQuery,
    { id: executionId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );

  // Live view of an in-flight run: while the execution is QUEUED or RUNNING, poll
  // the node so the status flips and the output streams in without a manual
  // reload. The refetched payload lands in the Relay store, so this component
  // re-renders from it; the interval stops itself once the status is final.
  const isInFlight = isExecutionInFlight(execution?.status);
  useEffect(() => {
    if (!isInFlight) return undefined;
    const interval = setInterval(() => {
      fetchQuery(environment, scriptExecutionDetailRelayQuery, { id: executionId }).subscribe({});
    }, IN_FLIGHT_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [isInFlight, environment, executionId]);

  const handleBack = useSafeBack(execution?.scriptId ? scriptExecutionsRoute(execution.scriptId) : routes.scripts.list);

  // An execution that is not there: the error under the page's title, so the header keeps its section and crumb
  // (CU-17tkuw6egnj). Its script is not known, so Back's way out is the scripts list, as the page's own Back's.
  if (!execution) {
    return (
      <PageLoadFailure title={EXECUTION_DETAILS_TITLE} listHref={routes.scripts.list} className={PAGE_CLASS}>
        <NotFoundError message="Execution not found" />
      </PageLoadFailure>
    );
  }

  const copyDetails = () => {
    const zone = execution.machine?.timezone;
    const zoneLabel = formatTimeZone(zone, execution.dispatchedAt);
    const lines = [
      `Execution ID: ${execution.executionId}`,
      `Script Name: ${displayValue(execution.scriptName)}`,
      `Machine ID: ${displayValue(execution.machine?.machineId)}`,
      `Customer: ${displayValue(execution.machine?.organization?.name)}`,
      `Executed by: ${initiatorName(execution.initiator)}`,
      `Status: ${[executionStatusLabel(execution.status), executionFailureReasonLabel(execution.failureReason)].filter(Boolean).join(' · ')}`,
      `Exit Code: ${displayValue(execution.exitCode)}`,
      `Privilege Level: ${privilegeLevelLabel(execution.privilegeLevel)}`,
      ...(isEmptyValue(zoneLabel)
        ? []
        : [
            `Device Timezone: ${zoneLabel}`,
            `Device Start Time: ${formatDateTimeInZone(execution.dispatchedAt, zone)}`,
            `Device Finish Time: ${formatDateTimeInZone(execution.finishedAt, zone)}`,
          ]),
      `Your Timezone: ${formatTimeZone(viewerTimeZone(), execution.dispatchedAt)}`,
      `Start Time: ${formatDateTime(execution.dispatchedAt)}`,
      `Finish Time: ${formatDateTime(execution.finishedAt)}`,
      `Execution Time (ms): ${displayValue(execution.executionTimeMs)}`,
      `Result: ${displayValue(executionOutput(execution))}`,
    ];
    void copy(lines.join('\n'), { successDescription: 'Execution details copied' });
  };
  const actions: PageActionButton[] = [
    {
      label: 'Copy Execution Details',
      variant: 'outline',
      icon: <Copy01Icon className="h-6 w-6 text-ods-text-secondary" />,
      onClick: copyDetails,
    },
  ];
  const machineId = execution.machine?.machineId;
  const nativeExecutionId = execution.executionId;
  const isCancellable =
    execution.source === ExecutionSource.MANUAL && execution.status === ScriptExecutionStatus.RUNNING;
  if (machineId && nativeExecutionId && isCancellable) {
    actions.push({
      label: 'Cancel Execution',
      variant: 'outline',
      onClick: () => cancelExecution(machineId, nativeExecutionId),
      loading: isCancelling,
      requires: cancelRequires,
    });
  }

  return <ExecutionDetailsPage execution={execution} isInFlight={isInFlight} onBack={handleBack} actions={actions} />;
}

/** Disabled Copy placeholder shown in the chrome while the execution loads. */
const LOADING_EXECUTION_ACTIONS: PageActionButton[] = [
  {
    label: 'Copy Execution Details',
    variant: 'outline',
    icon: <Copy01Icon className="h-6 w-6 text-ods-text-secondary" />,
    disabled: true,
    onClick: noop,
  },
];

export function ScriptExecutionDetailsView({ executionId }: ScriptExecutionDetailsViewProps) {
  return (
    <LoadingSuspense live label="Loading execution details">
      <ScriptExecutionDetailsReader executionId={executionId} />
    </LoadingSuspense>
  );
}

function ScriptExecutionDetailsReader({ executionId }: ScriptExecutionDetailsViewProps) {
  // In a loading scope (its boundary's fallback, or an outer loading state) it draws itself with no data and runs no read.
  if (useLoadingScope()) return <ScriptExecutionDetailsLoading />;
  return <ScriptExecutionDetailsContent executionId={executionId} />;
}

/** The page before its execution: the same page, drawing itself in the loading scope. */
function ScriptExecutionDetailsLoading() {
  const handleBack = useSafeBack(routes.scripts.list);
  return (
    <ExecutionDetailsPage execution={null} isInFlight={false} onBack={handleBack} actions={LOADING_EXECUTION_ACTIONS} />
  );
}
