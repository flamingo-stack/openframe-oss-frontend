'use client';

import { useEffect, useRef, useState } from 'react';
import { fetchQuery, useRelayEnvironment } from 'react-relay';
import { createOperationDescriptor, getRequest, type GraphQLTaggedNode, type Subscription } from 'relay-runtime';
import type { incidentMingoSummaryQuery as IncidentMingoSummaryQueryType } from '@/__generated__/incidentMingoSummaryQuery.graphql';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { IncidentMingoSummaryStatus } from '@/generated/schema-enums';
import { sessionPollsAllowed } from '@/lib/session-poll';

const FAST_REFRESH_INTERVAL_MS = 5_000;
const FAST_REFRESH_WINDOW_MS = 120_000;
const SLOW_REFRESH_INTERVAL_MS = 30_000;
const TRANSITION_WATCH_WINDOW_MS = 30_000;

/** A status change asking the summary to be read again; a new object for every change. */
export interface SummaryRefreshRequest {
  incidentId: string;
}

export interface SummaryRefreshTarget {
  incidentId: string;
  refreshRequest?: SummaryRefreshRequest;
}

type SummaryState = IncidentMingoSummaryQueryType['response']['insight']['mingoSummary'];

interface SummarySnapshot {
  /** Status and generation time. Not the text: the overdue notice is added on read and changes without a new summary. */
  generation: string;
  pending: boolean;
}

interface TransitionRefresh {
  request: SummaryRefreshRequest;
  /** The stored summary when the first read after the change went out; the watch ends once a read brings another. */
  baseline?: SummarySnapshot;
  /** A read after the change succeeded, so a later failed read is not the change failing to update the summary. */
  answered: boolean;
  watchUntil: number;
}

function snapshotOf(state: SummaryState): SummarySnapshot {
  return {
    generation: state ? `${state.status}|${state.summary?.generatedAt ?? ''}` : '',
    pending: state?.status === IncidentMingoSummaryStatus.PENDING,
  };
}

function nextRefreshDelay(
  now: number,
  fastRefreshUntil: number,
  refreshAfterTransition: boolean,
  pending: boolean,
  visible: boolean,
): number | undefined {
  if (!refreshAfterTransition && (!pending || !visible)) return undefined;
  return now < fastRefreshUntil ? FAST_REFRESH_INTERVAL_MS : SLOW_REFRESH_INTERVAL_MS;
}

/**
 * Keeps the summary read while it is PENDING and after a status change; true when a read owed to that change failed.
 * The backend queues the new summary on a later scheduler pass, so the first reads after a status change can still
 * return the old READY summary: the watch ends when a read brings PENDING or another generation, or when its window
 * passes without one. A summary already PENDING at the change starts the watch again from the result it brings. Watch
 * reads go out in a hidden tab too: the window bounds them, and nothing reads on return.
 */
export function useIncidentSummaryRefresh(
  query: GraphQLTaggedNode,
  { incidentId, refreshRequest }: SummaryRefreshTarget,
  pending: boolean,
) {
  const environment = useRelayEnvironment();
  const subscriptionOpen = useSubscriptionOpen();
  const activeTransitionRefresh = useRef<TransitionRefresh>(undefined);
  const [failedRefresh, setFailedRefresh] = useState<SummaryRefreshRequest>();
  const requestForIncident = refreshRequest?.incidentId === incidentId ? refreshRequest : undefined;

  useEffect(() => {
    if (!subscriptionOpen) return undefined;
    let lastRefreshAt = Date.now();
    const variables = { id: incidentId };
    const operation = createOperationDescriptor(getRequest(query), variables);
    const newTransition =
      requestForIncident !== undefined && activeTransitionRefresh.current?.request !== requestForIncident;
    if (newTransition) {
      activeTransitionRefresh.current = {
        request: requestForIncident,
        answered: false,
        watchUntil: lastRefreshAt + TRANSITION_WATCH_WINDOW_MS,
      };
    }
    const transitionRefresh =
      activeTransitionRefresh.current?.request === requestForIncident ? activeTransitionRefresh.current : undefined;
    if (!pending && !needsTransitionRefresh()) return undefined;

    const fastRefreshUntil = lastRefreshAt + FAST_REFRESH_WINDOW_MS;
    const requestIdentifier = operation.request.identifier;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: Subscription | undefined;
    let stopped = false;

    function storedSummary(): SummaryState {
      const stored = environment.lookup(operation.fragment).data as IncidentMingoSummaryQueryType['response'] | null;
      return stored?.insight?.mingoSummary;
    }

    // Ends the watch on PENDING or another generation. A summary already being generated at the change can finish
    // before the backend queues the one for the change, so its result starts the watch again instead of ending it.
    function followChange(state: SummaryState) {
      const baseline = transitionRefresh?.baseline;
      if (!transitionRefresh || !baseline) return;
      const read = snapshotOf(state);
      if (baseline.pending) {
        if (read.pending) return;
        transitionRefresh.baseline = read;
        transitionRefresh.watchUntil = Date.now() + TRANSITION_WATCH_WINDOW_MS;
      } else if (read.pending || read.generation !== baseline.generation) {
        transitionRefresh.watchUntil = 0;
      }
    }

    function needsTransitionRefresh() {
      return transitionRefresh !== undefined && Date.now() < transitionRefresh.watchUntil;
    }

    function scheduleRefresh() {
      if (stopped) return;
      const delay = nextRefreshDelay(
        Date.now(),
        fastRefreshUntil,
        needsTransitionRefresh(),
        pending,
        document.visibilityState !== 'hidden',
      );
      if (delay !== undefined) timer = setTimeout(refresh, delay);
    }

    function clearRefreshTimer() {
      clearTimeout(timer);
      timer = undefined;
    }

    // Only the watch's reads can fail the change, and only until one of them succeeds: a pending poll or a later
    // watch read that errors leaves the card as it was.
    function finishRefresh(completed: boolean, owedToTransition: boolean) {
      request = undefined;
      if (transitionRefresh) {
        if (completed) {
          transitionRefresh.answered = true;
          setFailedRefresh(undefined);
        } else if (owedToTransition && !transitionRefresh.answered) {
          setFailedRefresh(transitionRefresh.request);
        }
      }
      scheduleRefresh();
    }

    function refresh() {
      clearRefreshTimer();
      const refreshingAfterTransition = needsTransitionRefresh();
      if (stopped || request || (!pending && !refreshingAfterTransition)) return;
      if (
        (!refreshingAfterTransition && document.visibilityState === 'hidden') ||
        !sessionPollsAllowed() ||
        // Relay coalesces identical reads, so a status-triggered refresh waits for the earlier read to finish.
        (refreshingAfterTransition && environment.isRequestActive(requestIdentifier))
      ) {
        scheduleRefresh();
        return;
      }
      lastRefreshAt = Date.now();
      if (refreshingAfterTransition && transitionRefresh && !transitionRefresh.baseline) {
        transitionRefresh.baseline = snapshotOf(storedSummary());
      }
      fetchQuery<IncidentMingoSummaryQueryType>(environment, query, variables, {
        fetchPolicy: 'network-only',
      }).subscribe({
        start: subscription => {
          request = subscription;
        },
        next: response => followChange(response.insight.mingoSummary),
        complete: () => finishRefresh(true, refreshingAfterTransition),
        error: () => finishRefresh(false, refreshingAfterTransition),
      });
    }

    function refreshOnReturn() {
      if (document.visibilityState === 'hidden') {
        clearRefreshTimer();
        scheduleRefresh();
        return;
      }
      if (request) return;
      if (Date.now() - lastRefreshAt >= FAST_REFRESH_INTERVAL_MS) {
        refresh();
      } else if (timer === undefined) {
        scheduleRefresh();
      }
    }

    if (needsTransitionRefresh()) refresh();
    else scheduleRefresh();
    if (pending) {
      document.addEventListener('visibilitychange', refreshOnReturn);
      window.addEventListener('focus', refreshOnReturn);
    }
    return () => {
      stopped = true;
      clearRefreshTimer();
      document.removeEventListener('visibilitychange', refreshOnReturn);
      window.removeEventListener('focus', refreshOnReturn);
      request?.unsubscribe();
    };
  }, [environment, incidentId, pending, query, requestForIncident, subscriptionOpen]);

  return failedRefresh !== undefined && failedRefresh === requestForIncident;
}
