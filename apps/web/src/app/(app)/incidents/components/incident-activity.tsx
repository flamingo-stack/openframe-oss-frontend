'use client';

import { LoadingSuspense, UnifiedSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { apiClient } from '@/lib/api-client';
import { formatUtcDateTimeWithSeconds } from '@/lib/format-date';
import { sessionPollsAllowed, sessionRetry } from '@/lib/session-poll';
import { useIncident } from '../hooks/use-incident';

interface IncidentActivityEvent {
  eventId: string;
  occurredAt: string;
  action: string;
  actionLabel: string;
  actorName: string;
  deviceName: string | null;
}

interface IncidentActivityPage {
  events: IncidentActivityEvent[];
  nextCursor: string | null;
}

export interface ActivityRefreshRequest {
  groupId: string;
  requestedAt: number;
}

/** Waits for Pinot to index an audit event after the action succeeds. */
const ACTIVITY_REFRESH_DELAYS = [0, 1200, 3000, 6500, 12000];

async function readActivity(groupId: string, after: string | null, signal: AbortSignal) {
  const cursorQuery = after ? `?${new URLSearchParams({ after })}` : '';
  const response = await apiClient.get<IncidentActivityPage>(
    `/api/v1/incidents/${encodeURIComponent(groupId)}/activity${cursorQuery}`,
    { signal },
  );
  const activityPage = response.ok ? response.data : undefined;
  const hasActivityPage = activityPage != null && Array.isArray(activityPage.events);
  if (!hasActivityPage) {
    throw new Error('Could not load incident activity.');
  }
  return activityPage;
}

function ActivityLoading() {
  return (
    <div role="status" aria-label="Loading incident activity">
      <UnifiedSkeleton className="h-24 w-full" />
    </div>
  );
}

function ActivityTable({ events }: { events: IncidentActivityEvent[] }) {
  const uniqueEvents = new Map<string, IncidentActivityEvent>();
  for (const event of events) {
    if (!uniqueEvents.has(event.eventId)) uniqueEvents.set(event.eventId, event);
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-ods-border">
      <table aria-label="What Was Done" className="w-full text-left text-h5">
        <thead className="bg-ods-card text-ods-text-secondary">
          <tr>
            {['Time', 'Action', 'By'].map(heading => (
              <th key={heading} scope="col" className="px-4 py-3 font-medium">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-ods-text-primary">
          {[...uniqueEvents.values()].map(({ eventId, occurredAt, actionLabel, actorName, deviceName }) => (
            <tr key={eventId} className="border-t border-ods-border align-top">
              <td className="whitespace-nowrap px-4 py-3">
                <time dateTime={occurredAt}>{formatUtcDateTimeWithSeconds(occurredAt)} UTC</time>
              </td>
              <td className="px-4 py-3">
                {actionLabel}
                {deviceName && <span className="block text-ods-text-secondary">{deviceName}</span>}
              </td>
              <td className="px-4 py-3">{actorName}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function IncidentActivityHistory({
  groupId,
  refreshRequest,
}: {
  groupId: string;
  refreshRequest?: ActivityRefreshRequest;
}) {
  const subscriptionOpen = useSubscriptionOpen();
  const history = useInfiniteQuery({
    queryKey: ['incident-activity', groupId],
    queryFn: ({ pageParam, signal }) => readActivity(groupId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last, _pages, _lastParam, pageParams) =>
      last.nextCursor && !pageParams.includes(last.nextCursor) ? last.nextCursor : null,
    enabled: subscriptionOpen,
    staleTime: 0,
    retry: sessionRetry(1),
  });
  const { refetch } = history;

  useEffect(() => {
    const shouldRefreshActivity = subscriptionOpen && refreshRequest != null && refreshRequest.groupId === groupId;
    if (!shouldRefreshActivity) return undefined;

    const elapsed = Date.now() - refreshRequest.requestedAt;
    const timers = ACTIVITY_REFRESH_DELAYS.filter(delay => delay >= elapsed || delay === 0).map(delay =>
      window.setTimeout(
        () => {
          if (sessionPollsAllowed()) void refetch({ cancelRefetch: false });
        },
        Math.max(0, delay - elapsed),
      ),
    );
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [groupId, refetch, refreshRequest, subscriptionOpen]);

  if (history.isPending) return <ActivityLoading />;

  const events = history.data?.pages.flatMap(page => page.events) ?? [];
  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)]">
      {history.isError && !history.isFetchNextPageError && (
        <div className="flex items-center gap-[var(--spacing-system-m)]">
          <p role="alert" className="text-ods-text-primary">
            Could not load incident activity.
          </p>
          <Button
            type="button"
            variant="outline"
            size="small"
            loading={history.isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </div>
      )}
      {events.length > 0 && <ActivityTable events={events} />}
      {events.length === 0 && !history.isError && (
        <p className="text-ods-text-secondary">No actions have been recorded for this incident.</p>
      )}
      {history.hasNextPage && (
        <div className="flex items-center gap-[var(--spacing-system-m)]">
          {history.isFetchNextPageError && (
            <p role="alert" className="text-ods-text-primary">
              Could not load more incident activity.
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            size="small"
            disabled={history.isFetching}
            loading={history.isFetchingNextPage}
            onClick={() => void history.fetchNextPage()}
          >
            {history.isFetchNextPageError ? 'Retry loading more' : 'Load more'}
          </Button>
        </div>
      )}
    </div>
  );
}

interface IncidentActivityProps {
  incidentId: string;
  refreshRequest?: ActivityRefreshRequest;
}

function IncidentActivityReader({ incidentId, refreshRequest }: IncidentActivityProps) {
  const { insightGroupId } = useIncident(incidentId);
  if (!insightGroupId) return null;
  return <IncidentActivityHistory groupId={insightGroupId} refreshRequest={refreshRequest} />;
}

export function IncidentActivity(props: IncidentActivityProps) {
  return (
    <LoadingSuspense label="Loading incident activity" fallback={<ActivityLoading />}>
      <IncidentActivityReader {...props} />
    </LoadingSuspense>
  );
}
