'use client';

import { AgentMark, LoadingSuspense, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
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

const SUMMARY_FRAME = 'overflow-hidden rounded-[6px] border border-ods-border bg-ods-card';

/** A slow or unavailable summary leaves the existing incident details usable. */
export function IncidentMingoSummary(props: IncidentMingoSummaryProps) {
  return (
    <ContentErrorBoundary title="Mingo summary" message="Couldn't load the Mingo summary." resetKey={props.incidentId}>
      <LoadingSuspense label="Loading Mingo summary">
        <IncidentMingoSummaryReader {...props} />
      </LoadingSuspense>
    </ContentErrorBoundary>
  );
}

function IncidentMingoSummaryReader(props: IncidentMingoSummaryProps) {
  if (useLoadingScope()) {
    return (
      <section aria-label="Mingo incident summary" className={SUMMARY_FRAME}>
        <div className="flex flex-col gap-2 p-[var(--spacing-system-m)]">
          <TextLineSkeleton type="h4" className="w-full max-w-96" />
          <TextLineSkeleton type="h6" className="max-w-36" />
        </div>
      </section>
    );
  }
  return <IncidentMingoSummaryLive {...props} />;
}

function IncidentMingoSummaryLive(props: IncidentMingoSummaryProps) {
  const { incidentId } = props;
  const retryKey = useRetryKey();
  const { insight } = useLazyLoadQuery<MingoSummaryQuery>(
    incidentMingoSummaryQuery,
    { id: incidentId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const state = insight.mingoSummary;
  const pending = state?.status === IncidentMingoSummaryStatus.PENDING;
  useIncidentSummaryRefresh(incidentMingoSummaryQuery, props, pending);
  if (!state) return null;

  const { summary, status } = state;
  const failureMessage = summary ? 'Could not update the summary.' : 'Mingo summary is unavailable.';

  return (
    <section aria-label="Mingo incident summary" className={SUMMARY_FRAME}>
      {summary && (
        <h2 className="border-b border-ods-border px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] text-ods-text-primary text-h4">
          {summary.whatIsWrong}
        </h2>
      )}
      <div className="flex flex-wrap items-center gap-x-[var(--spacing-system-m)] gap-y-1 px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] text-ods-text-secondary text-h6">
        <span className="flex items-center gap-2">
          <AgentMark agent="mingo" className="size-4" color="currentColor" />
          {summary ? 'Summarized by Mingo' : 'Mingo summary'}
        </span>
        {summary && <time dateTime={summary.generatedAt}>{formatDateTime(summary.generatedAt)}</time>}
        {pending && <span role="status">{summary ? 'Updating summary…' : 'Preparing Mingo summary…'}</span>}
        {status === IncidentMingoSummaryStatus.FAILED && <span role="status">{failureMessage}</span>}
      </div>
      {summary && (
        <dl className="grid divide-y divide-ods-border border-t border-ods-border md:grid-cols-3 md:divide-x md:divide-y-0">
          {[
            { label: 'What to do', text: summary.whatToDo },
            { label: 'Risk of doing it', text: summary.riskIfDone },
            { label: 'Risk of not doing it', text: summary.riskIfNotDone },
          ].map(({ label, text }) => (
            <div key={label} className="min-w-0 px-[var(--spacing-system-m)] py-[var(--spacing-system-s)]">
              <dt className="text-ods-text-secondary text-h6">{label}</dt>
              <dd className="mt-1 break-words text-ods-text-primary text-h5">{text}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
