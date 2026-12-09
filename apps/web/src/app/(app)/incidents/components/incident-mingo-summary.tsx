'use client';

import { AgentMark, LoadingSuspense, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentMingoSummaryQuery as MingoSummaryQuery } from '@/__generated__/incidentMingoSummaryQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { IncidentMingoSummaryStatus } from '@/generated/schema-enums';
import { formatDateTime } from '@/lib/format-date';
import { type IncidentMingoSummaryProps, useIncidentSummaryRefresh } from '../hooks/use-incident-summary-refresh';

const incidentMingoSummaryQuery = graphql`
  query incidentMingoSummaryQuery($id: ID!) {
    insight(id: $id) {
      mingoSummary {
        status
        summary {
          whatIsWrong
          whatToDo
          riskIfDone
          riskIfNotDone
          generatedAt
        }
      }
    }
  }
`;

interface IncidentMingoSummaryCardProps extends IncidentMingoSummaryProps {
  action?: ReactNode;
}

const SUMMARY_FRAME = 'overflow-hidden rounded-md border border-ods-border bg-ods-card';

/** A slow or unavailable summary leaves the existing incident details usable. */
export function IncidentMingoSummary(props: IncidentMingoSummaryCardProps) {
  if (useLoadingScope()) return <IncidentMingoSummarySkeleton />;

  return (
    <ContentErrorBoundary
      title="Mingo summary"
      message="Couldn't load the Mingo summary."
      resetKey={props.incidentId}
      fallback={retry => (
        <IncidentMingoSummaryCard
          action={props.action}
          statusMessage="Couldn't load the Mingo summary."
          onRetry={retry}
        />
      )}
    >
      <IncidentMingoSummaryLoader {...props} />
    </ContentErrorBoundary>
  );
}

function IncidentMingoSummaryLoader(props: IncidentMingoSummaryCardProps) {
  return (
    <LoadingSuspense className="contents" status={false}>
      <IncidentMingoSummaryReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentMingoSummaryReader(props: IncidentMingoSummaryCardProps) {
  if (useLoadingScope()) return <IncidentMingoSummarySkeleton />;
  return <IncidentMingoSummaryLive {...props} />;
}

function IncidentMingoSummarySkeleton() {
  return (
    <section aria-label="Mingo incident summary" aria-busy="true" className={SUMMARY_FRAME}>
      <div className="px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] text-h6">
        <TextLineSkeleton className="w-32" />
      </div>
    </section>
  );
}

function IncidentMingoSummaryLive(props: IncidentMingoSummaryCardProps) {
  const { incidentId, action } = props;
  const retryKey = useRetryKey();
  const { insight } = useLazyLoadQuery<MingoSummaryQuery>(
    incidentMingoSummaryQuery,
    { id: incidentId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const state = insight.mingoSummary;
  const pending = state?.status === IncidentMingoSummaryStatus.PENDING;
  const refreshFailed = useIncidentSummaryRefresh(incidentMingoSummaryQuery, props, pending);
  const summary = state?.summary;
  const status = state?.status;
  let statusMessage: string | undefined;
  if (status === IncidentMingoSummaryStatus.FAILED || refreshFailed) {
    statusMessage = summary ? 'Could not update the summary.' : 'Mingo summary is unavailable.';
  } else if (pending) {
    statusMessage = summary ? 'Updating summary…' : 'Preparing Mingo summary…';
  }

  return <IncidentMingoSummaryCard summary={summary} action={action} statusMessage={statusMessage} />;
}

interface IncidentMingoSummaryViewProps {
  summary?: NonNullable<MingoSummaryQuery['response']['insight']['mingoSummary']>['summary'];
  action?: ReactNode;
  statusMessage?: string;
  onRetry?: () => void;
}

function IncidentMingoSummaryCard({ summary, action, statusMessage, onRetry }: IncidentMingoSummaryViewProps) {
  if (!summary && !action && !statusMessage) return null;

  return (
    <section aria-label="Mingo incident summary" className={SUMMARY_FRAME}>
      {summary && (
        <h2 className="whitespace-pre-line break-words border-b border-ods-border px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] text-ods-text-primary text-h4">
          {summary.whatIsWrong}
        </h2>
      )}
      <div className="flex flex-wrap items-center gap-x-[var(--spacing-system-m)] gap-y-[var(--spacing-system-xxs)] px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] text-ods-text-secondary text-h6">
        <span className="flex items-center gap-[var(--spacing-system-xs)]">
          <AgentMark agent="mingo" className="size-4 shrink-0 text-ods-flamingo-cyan" color="currentColor" />
          {summary ? 'Summarized by Mingo' : 'Mingo summary'}
        </span>
        {summary && <time dateTime={summary.generatedAt}>{formatDateTime(summary.generatedAt)}</time>}
        <span role="status" aria-atomic="true" className="empty:sr-only">
          {statusMessage}
        </span>
        {onRetry && (
          <Button variant="outline" size="small" onClick={onRetry}>
            Retry
          </Button>
        )}
      </div>
      {(summary || action) && (
        <div className="flex flex-col border-t border-ods-border content-md:flex-row">
          {summary && (
            <dl className="grid min-w-0 flex-1 divide-y divide-ods-border content-md:grid-cols-[2fr_1fr_1fr] content-md:divide-x content-md:divide-y-0">
              {[
                { label: 'What to do', text: summary.whatToDo },
                { label: 'Risk of doing it', text: summary.riskIfDone },
                { label: 'Risk of not doing it', text: summary.riskIfNotDone },
              ].map(({ label, text }) => (
                <div key={label} className="min-w-0 px-[var(--spacing-system-m)] py-[var(--spacing-system-s)]">
                  <dt className="text-ods-text-secondary text-h6">{label}</dt>
                  <dd className="mt-[var(--spacing-system-xxs)] break-words text-ods-text-primary text-h4">{text}</dd>
                </div>
              ))}
            </dl>
          )}
          {action && (
            <div className="ml-auto shrink-0 self-end px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] content-md:self-center">
              {action}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
