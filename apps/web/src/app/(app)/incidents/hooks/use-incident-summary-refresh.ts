'use client';

import { useEffect, useRef, useState } from 'react';
import { fetchQuery, useRelayEnvironment } from 'react-relay';
import { createOperationDescriptor, getRequest, type GraphQLTaggedNode, type Subscription } from 'relay-runtime';
import type { incidentMingoSummaryQuery as MingoSummaryQuery } from '@/__generated__/incidentMingoSummaryQuery.graphql';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { sessionPollsAllowed } from '@/lib/session-poll';

const FAST_REFRESH_INTERVAL_MS = 5_000;
const FAST_REFRESH_WINDOW_MS = 120_000;
const SLOW_REFRESH_INTERVAL_MS = 30_000;
const TRANSITION_RETRY_WINDOW_MS = 30_000;

export interface IncidentMingoSummaryProps {
  incidentId: string;
  refreshRequest?: { incidentId: string };
}

interface TransitionRefresh {
  request: NonNullable<IncidentMingoSummaryProps['refreshRequest']>;
  retryUntil: number;
}

/** Relay coalesces identical reads, so a status-triggered refresh waits for the earlier read to finish. */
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

export function useIncidentSummaryRefresh(
  query: GraphQLTaggedNode,
  { incidentId, refreshRequest }: IncidentMingoSummaryProps,
  pending: boolean,
) {
  const environment = useRelayEnvironment();
  const subscriptionOpen = useSubscriptionOpen();
  const activeTransitionRefresh = useRef<TransitionRefresh>(undefined);
  const [failedRefresh, setFailedRefresh] = useState<TransitionRefresh['request']>();

  useEffect(() => {
    if (!subscriptionOpen) return undefined;
    let lastRefreshAt = Date.now();
    const requestForIncident = refreshRequest?.incidentId === incidentId ? refreshRequest : undefined;
    const newTransition =
      requestForIncident !== undefined && activeTransitionRefresh.current?.request !== requestForIncident;
    if (newTransition) {
      activeTransitionRefresh.current = {
        request: requestForIncident,
        retryUntil: lastRefreshAt + TRANSITION_RETRY_WINDOW_MS,
      };
    }
    const transitionRefresh =
      activeTransitionRefresh.current?.request === requestForIncident ? activeTransitionRefresh.current : undefined;
    if (!pending && !needsTransitionRefresh()) return undefined;

    const fastRefreshUntil = lastRefreshAt + FAST_REFRESH_WINDOW_MS;
    const variables = { id: incidentId };
    const requestIdentifier = createOperationDescriptor(getRequest(query), variables).request.identifier;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: Subscription | undefined;
    let stopped = false;

    function needsTransitionRefresh() {
      return transitionRefresh !== undefined && Date.now() < transitionRefresh.retryUntil;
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

    function finishRefresh(completed: boolean) {
      request = undefined;
      if (transitionRefresh) {
        if (completed) transitionRefresh.retryUntil = 0;
        setFailedRefresh(completed ? undefined : transitionRefresh.request);
      }
      scheduleRefresh();
    }

    function refresh(afterTransition = false) {
      clearRefreshTimer();
      const refreshingAfterTransition = needsTransitionRefresh();
      if (stopped || request || (!pending && !refreshingAfterTransition)) return;
      if (
        (!afterTransition && document.visibilityState === 'hidden') ||
        !sessionPollsAllowed() ||
        (refreshingAfterTransition && environment.isRequestActive(requestIdentifier))
      ) {
        scheduleRefresh();
        return;
      }
      lastRefreshAt = Date.now();
      fetchQuery<MingoSummaryQuery>(environment, query, variables, {
        fetchPolicy: 'network-only',
      }).subscribe({
        start: subscription => {
          request = subscription;
        },
        complete: () => finishRefresh(true),
        error: () => finishRefresh(false),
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

    if (needsTransitionRefresh()) refresh(newTransition);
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
  }, [environment, incidentId, pending, query, refreshRequest, subscriptionOpen]);

  return failedRefresh !== undefined && failedRefresh === refreshRequest && failedRefresh.incidentId === incidentId;
}
