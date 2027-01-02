/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import {
  type TimeTrackerData,
  type TimeTrackerEntry,
  TimeTrackerProvider,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useLazyLoadQuery, useMutation, usePaginationFragment } from 'react-relay';
import type { cancelTimerMutation as CancelTimerMutationType } from '@/__generated__/cancelTimerMutation.graphql';
import type { currentTimerRelayQuery as CurrentTimerRelayQueryType } from '@/__generated__/currentTimerRelayQuery.graphql';
import type { myTimeEntriesRelay_query$key as MyTimeEntriesFragmentKey } from '@/__generated__/myTimeEntriesRelay_query.graphql';
import type { myTimeEntriesRelayPaginationQuery as MyTimeEntriesPaginationQueryType } from '@/__generated__/myTimeEntriesRelayPaginationQuery.graphql';
import type { myTimeEntriesRelayQuery as MyTimeEntriesRelayQueryType } from '@/__generated__/myTimeEntriesRelayQuery.graphql';
import type { pauseTimerMutation as PauseTimerMutationType } from '@/__generated__/pauseTimerMutation.graphql';
import type { resumeTimerMutation as ResumeTimerMutationType } from '@/__generated__/resumeTimerMutation.graphql';
import type { startTimerMutation as StartTimerMutationType } from '@/__generated__/startTimerMutation.graphql';
import type { stopTimerMutation as StopTimerMutationType } from '@/__generated__/stopTimerMutation.graphql';
import { employeeDetailHref } from '@/app/(app)/settings/employees/routes';
import { isUnmet } from '@/app/components/access/requirement-tooltip';
import { type ManualEntryEditTarget, ManualEntryModal } from '@/app/components/manual-entry-modal';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { ContentErrorBoundary, drawNothing, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { HydratorBoundary } from '@/app/components/shared/hydrator-boundary';
import { useTimeEntryRequirements } from '@/app/components/shared/work-time-table/use-time-entry-requirements';
import { useTicketCustomerSelection } from '@/app/components/use-ticket-customer-selection';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { TimerState } from '@/generated/schema-enums';
import { cancelTimerMutation } from '@/graphql/time-tracker/cancel-timer-mutation';
import { currentTimerRelayQuery } from '@/graphql/time-tracker/current-timer-relay';
import { myTimeEntriesRelayFragment, myTimeEntriesRelayQuery } from '@/graphql/time-tracker/my-time-entries-relay';
import { pauseTimerMutation } from '@/graphql/time-tracker/pause-timer-mutation';
import { resumeTimerMutation } from '@/graphql/time-tracker/resume-timer-mutation';
import { startTimerMutation } from '@/graphql/time-tracker/start-timer-mutation';
import { stopTimerMutation } from '@/graphql/time-tracker/stop-timer-mutation';
import {
  CLEAR_ORGANIZATION_ID,
  CLEAR_TICKET_ID,
  formatDurationLabel,
  makeCancelTimerUpdater,
  makeSetCurrentTimerUpdater,
  makeStopTimerUpdater,
  mapTimeEntryToLastEntry,
  mapTimerToTrackerState,
  notifyTimeEntriesChanged,
  type TimeEntryNodeShape,
  toOrganizationGlobalId,
  toTicketGlobalId,
} from '@/graphql/time-tracker/time-tracker-helpers';
import { useAuthStore } from '@/stores';

/**
 * Host for the global time-tracker panel, mounted around the whole app shell.
 *
 * `enabled` (a resolved session + an unlocked workspace, and here Time entries View) is passed DOWN, never
 * used to decide whether to mount: this used to return `<>{children}</>` when
 * off, and the moment the answer landed mid-boot the
 * element type at this position changed and React remounted the entire
 * `CoreAppLayout` and the page inside it. See the comment at its call site in
 * `app-layout.tsx`. Everything that costs anything — the two Relay hydrators,
 * the modals, and the ticket/customer option queries — is gated on `enabled`
 * instead, so a mounted-but-disabled host issues no requests, and the lib
 * provider supplies NO context, exactly as when it was absent.
 */
export function TimeTrackerHostProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  // RBAC: the running timer and the recent entries are Time entries reads. While the answer is on its way the host is
  // off as well, so nothing is asked that the backend may refuse.
  const mayView = usePermissionGate('TIME_ENTRIES_VIEW') === 'allowed';
  return <TimeTrackerHost enabled={enabled && mayView}>{children}</TimeTrackerHost>;
}

function TimeTrackerHost({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const currentUserId = useAuthStore(state => state.user?.id);
  // RBAC: logging one's own time needs Time entries Manage (`useTimeEntryRequirements`). The lib's panel has no place
  // for the reason, so without it the panel's writes are drawn disabled: start, pause and resume, finish, manual entry
  // and editing a recent entry. Cancel Entry shows only while a timer runs, which this person could not have started.
  const canLog = !isUnmet(useTimeEntryRequirements().own);

  const [timerNode, setTimerNode] = useState<TimeEntryNodeShape | null>(null);
  // The timer could not be read: whether one runs is unknown, so no tracker is offered (a Start would be a guess).
  const [timerFailed, setTimerFailed] = useState(false);
  const [recentNodes, setRecentNodes] = useState<TimeEntryNodeShape[]>([]);
  const [notes, setNotes] = useState('');
  const [manualEntryOpen, setManualEntryOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<ManualEntryEditTarget | null>(null);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  const {
    ticketId: selectedTicketId,
    customerId: selectedCustomerId,
    customerLocked,
    ticketOptions: ticketOptionsList,
    customerOptions: customerOptionsList,
    ticketsLoading,
    customersLoading,
    setTicketSearch,
    setCustomerSearch,
    selectTicket,
    selectCustomer,
    reset: resetTicketCustomer,
  } = useTicketCustomerSelection({ enabled });

  const [startTimer, isStarting] = useMutation<StartTimerMutationType>(startTimerMutation);
  const [pauseTimer, isPausing] = useMutation<PauseTimerMutationType>(pauseTimerMutation);
  const [resumeTimer, isResuming] = useMutation<ResumeTimerMutationType>(resumeTimerMutation);
  const [stopTimer, isSubmitting] = useMutation<StopTimerMutationType>(stopTimerMutation);
  const [cancelTimer, isCancelling] = useMutation<CancelTimerMutationType>(cancelTimerMutation);

  // Stable: the hydrator's effect runs on it. An answer after a failed read brings the tracker back.
  const onTimer = useCallback((node: TimeEntryNodeShape | null) => {
    setTimerNode(node);
    setTimerFailed(false);
  }, []);

  const clock = useMemo(() => mapTimerToTrackerState(timerNode), [timerNode]);

  // Seeded once from a timer that was already running when this mounted. Done
  // during render, and latched in state rather than a ref, so the composer never
  // draws one frame with an empty ticket/customer pair before adopting it.
  const [seeded, setSeeded] = useState(false);
  if (!seeded && timerNode) {
    if (timerNode.state === TimerState.RUNNING || timerNode.state === TimerState.PAUSED) {
      resetTicketCustomer({
        ticketId: timerNode.ticketId ?? null,
        ticketLabel: timerNode.ticketTitle ?? (timerNode.ticketNumber != null ? `#${timerNode.ticketNumber}` : null),
        customerId: timerNode.organizationId ?? null,
        customerLabel: timerNode.organization?.name ?? timerNode.ticket?.organizationName ?? null,
        // Locked only when ticket-derived; a customer picked without a ticket stays editable.
        lockCustomer: !!(timerNode.ticketId && timerNode.organizationId),
      });
      if (timerNode.notes) setNotes(timerNode.notes);
      setSeeded(true);
    }
  }

  const ticketOptions = useMemo(
    () => ticketOptionsList.map(option => ({ id: option.value, label: option.label })),
    [ticketOptionsList],
  );

  const customerOptions = useMemo(
    () => customerOptionsList.map(option => ({ id: option.value, label: option.label, imageUrl: option.imageUrl })),
    [customerOptionsList],
  );

  const recentEntries = useMemo(() => recentNodes.map(mapTimeEntryToLastEntry), [recentNodes]);

  const resetDraft = useCallback(() => {
    resetTicketCustomer();
    setNotes('');
    // Re-arm the seed: a new timer started after this reset adopts its own
    // ticket/customer pair.
    setSeeded(false);
  }, [resetTicketCustomer]);

  const onError = useCallback(
    (title: string) => (err: Error) => {
      toast({ title, description: err.message, variant: 'destructive' });
    },
    [toast],
  );

  const onStart = useCallback(() => {
    startTimer({
      variables: {
        input: {
          ticketId: toTicketGlobalId(selectedTicketId),
          organizationId: toOrganizationGlobalId(selectedCustomerId),
          notes: notes || null,
        },
      },
      updater: makeSetCurrentTimerUpdater('startTimer'),
      onError: onError('Failed to start timer'),
    });
  }, [startTimer, selectedTicketId, selectedCustomerId, notes, onError]);

  const onPause = useCallback(() => {
    pauseTimer({
      variables: {},
      updater: makeSetCurrentTimerUpdater('pauseTimer'),
      onError: onError('Failed to pause timer'),
    });
  }, [pauseTimer, onError]);

  const onResume = useCallback(() => {
    resumeTimer({
      variables: {},
      updater: makeSetCurrentTimerUpdater('resumeTimer'),
      onError: onError('Failed to resume timer'),
    });
  }, [resumeTimer, onError]);

  const onCancel = useCallback(() => {
    if (timerNode) setCancelConfirmOpen(true);
  }, [timerNode]);

  const confirmCancel = useCallback(() => {
    cancelTimer({
      variables: {},
      updater: timerNode ? makeCancelTimerUpdater(timerNode.id) : undefined,
      onCompleted: () => {
        resetDraft();
        setCancelConfirmOpen(false);
      },
      onError: onError('Failed to cancel timer'),
    });
  }, [cancelTimer, timerNode, resetDraft, onError]);

  const onSubmit = useCallback(() => {
    stopTimer({
      variables: {
        input: {
          ticketId: toTicketGlobalId(selectedTicketId) ?? CLEAR_TICKET_ID,
          organizationId: toOrganizationGlobalId(selectedCustomerId) ?? CLEAR_ORGANIZATION_ID,
          notes,
        },
      },
      updater: makeStopTimerUpdater(),
      onCompleted: () => {
        resetDraft();
        notifyTimeEntriesChanged(currentUserId ?? null);
      },
      onError: onError('Failed to save time entry'),
    });
  }, [stopTimer, selectedTicketId, selectedCustomerId, notes, resetDraft, onError, currentUserId]);

  const onEntriesChanged = useCallback(() => notifyTimeEntriesChanged(currentUserId ?? null), [currentUserId]);

  const onManualEntry = useCallback(() => setManualEntryOpen(true), []);

  const onOpenMyTime = useCallback(() => {
    if (currentUserId) router.push(employeeDetailHref(currentUserId));
  }, [router, currentUserId]);

  const onOpenMyTimeMenu = useCallback(() => {
    if (currentUserId) window.open(employeeDetailHref(currentUserId), '_blank', 'noopener,noreferrer');
  }, [currentUserId]);

  const onEntryClick = useCallback(
    (entry: TimeTrackerEntry) => {
      const node = recentNodes.find(candidate => candidate.id === entry.id);
      if (!node) return;
      setEditTarget({
        id: node.id,
        durationSeconds: node.durationSeconds,
        startedAt: node.startedAt,
        ticketId: node.ticketId ?? null,
        ticketNumber: node.ticketNumber ?? null,
        ticketTitle: node.ticketTitle ?? null,
        organizationId: node.organizationId ?? null,
        organizationName: node.organization?.name ?? node.ticket?.organizationName ?? null,
        notes: node.notes ?? null,
      });
    },
    [recentNodes],
  );

  const trackerData = useMemo<TimeTrackerData>(
    () => ({
      status: clock.status,
      runningSince: clock.runningSince,
      accumulatedMs: clock.accumulatedMs,
      ticketOptions,
      selectedTicketId,
      onSelectedTicketChange: selectTicket,
      onTicketSearch: setTicketSearch,
      ticketsLoading,
      customerOptions,
      selectedCustomerId,
      onSelectedCustomerChange: selectCustomer,
      onCustomerSearch: setCustomerSearch,
      customersLoading,
      customerLocked,
      notes,
      onNotesChange: setNotes,
      lastEntries: recentEntries,
      onStart,
      onPause,
      onResume,
      onCancel,
      onSubmit,
      onManualEntry: canLog ? onManualEntry : undefined,
      onEntryClick: canLog ? onEntryClick : undefined,
      onOpenMyTime,
      onOpenMyTimeMenu,
      isStarting: isStarting || isPausing || isResuming || !canLog,
      isSubmitting: isSubmitting || !canLog,
    }),
    [
      clock,
      ticketOptions,
      selectedTicketId,
      selectTicket,
      setTicketSearch,
      ticketsLoading,
      customerOptions,
      selectedCustomerId,
      selectCustomer,
      setCustomerSearch,
      customersLoading,
      customerLocked,
      notes,
      recentEntries,
      onStart,
      onPause,
      onResume,
      onCancel,
      onSubmit,
      onManualEntry,
      onEntryClick,
      onOpenMyTime,
      onOpenMyTimeMenu,
      isStarting,
      isPausing,
      isResuming,
      isSubmitting,
      canLog,
    ],
  );

  // `children` keeps ONE position in this tree whatever `enabled` says; only the
  // siblings around it come and go, and a sibling appearing costs the subtree
  // nothing. The modals mount their own `useTicketCustomerSelection`, so they are
  // part of "costs anything" and are gated too.
  return (
    <TimeTrackerProvider enabled={enabled && !timerFailed} {...trackerData}>
      {enabled && (
        <>
          {/* One boundary each: the timer failing leaves no tracker to offer, the recent entries failing costs their
              list. Neither has a place for a Retry, so a failed one is read again on the next page. */}
          <ContentErrorBoundary
            label="CurrentTimer"
            resetKey={pathname}
            fallback={drawNothing}
            onError={() => setTimerFailed(true)}
          >
            <HydratorBoundary>
              <CurrentTimerHydrator onTimer={onTimer} />
            </HydratorBoundary>
          </ContentErrorBoundary>
          <ContentErrorBoundary label="RecentTimeEntries" resetKey={pathname} fallback={drawNothing}>
            <HydratorBoundary>
              <RecentEntriesHydrator onEntries={setRecentNodes} />
            </HydratorBoundary>
          </ContentErrorBoundary>
        </>
      )}
      {children}
      {enabled && (
        <>
          <ManualEntryModal
            isOpen={manualEntryOpen}
            onClose={() => setManualEntryOpen(false)}
            onSuccess={onEntriesChanged}
          />
          <ManualEntryModal
            isOpen={!!editTarget}
            entry={editTarget}
            onClose={() => setEditTarget(null)}
            onSuccess={onEntriesChanged}
          />
          <ConfirmDialog
            open={cancelConfirmOpen}
            onOpenChange={setCancelConfirmOpen}
            title="Cancel Entry"
            description={
              <CancelEntryDescription runningSince={clock.runningSince} accumulatedMs={clock.accumulatedMs} />
            }
            variant="destructive"
            isPending={isCancelling}
            onConfirm={confirmCancel}
          />
        </>
      )}
    </TimeTrackerProvider>
  );
}

/**
 * The discarded time is shown live so it matches the still-ticking panel timer up to
 * the moment of confirmation. Static while paused (`runningSince` null).
 */
function CancelEntryDescription({
  runningSince,
  accumulatedMs,
}: {
  runningSince: number | null;
  accumulatedMs: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (runningSince == null) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [runningSince]);

  const elapsedMs = accumulatedMs + (runningSince != null ? now - runningSince : 0);
  return (
    <>
      The timer will stop and{' '}
      <span className="font-mono tabular-nums text-ods-error">{formatDurationLabel(elapsedMs / 1000)}</span> won't be
      logged.
    </>
  );
}

function CurrentTimerHydrator({ onTimer }: { onTimer: (node: TimeEntryNodeShape | null) => void }) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<CurrentTimerRelayQueryType>(
    currentTimerRelayQuery,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  useEffect(() => {
    onTimer(data.currentTimer ?? null);
  }, [data.currentTimer, onTimer]);
  return null;
}

function RecentEntriesHydrator({ onEntries }: { onEntries: (nodes: TimeEntryNodeShape[]) => void }) {
  const retryKey = useRetryKey();
  const queryData = useLazyLoadQuery<MyTimeEntriesRelayQueryType>(
    myTimeEntriesRelayQuery,
    { first: 3, after: null },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const { data } = usePaginationFragment<MyTimeEntriesPaginationQueryType, MyTimeEntriesFragmentKey>(
    myTimeEntriesRelayFragment,
    queryData,
  );
  const nodes = useMemo(
    // `node` can be null briefly after a delete removes the record but not the edge.
    () => data.myTimeEntries.edges.filter(edge => edge.node != null).map(edge => edge.node),
    [data.myTimeEntries.edges],
  );
  useEffect(() => {
    onEntries(nodes);
  }, [nodes, onEntries]);
  return null;
}
