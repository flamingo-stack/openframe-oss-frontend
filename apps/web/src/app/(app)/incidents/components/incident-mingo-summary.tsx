'use client';

import {
  AgentMark,
  LoadingSuspense,
  type TextLinesByBreakpoint,
  TextLinesByBreakpointSkeleton,
  TextLineSkeleton,
} from '@flamingo-stack/openframe-frontend-core/components';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentMingoSummaryQuery as IncidentMingoSummaryQueryType } from '@/__generated__/incidentMingoSummaryQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { IncidentMingoSummaryStatus } from '@/generated/schema-enums';
import { formatDateTime } from '@/lib/format-date';
import { type SummaryRefreshTarget, useIncidentSummaryRefresh } from '../hooks/use-incident-summary-refresh';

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

/**
 * A grouped incident's summary, over all of its devices. Read under the finding's field name, so the reads that keep
 * a pending summary fresh take either answer alike.
 */
const incidentMingoSummaryGroupQuery = graphql`
  query incidentMingoSummaryGroupQuery($id: ID!) {
    insight: insightGroup(id: $id) {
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

interface IncidentMingoSummaryProps extends SummaryRefreshTarget {
  action?: ReactNode;
  /** `incidentId` is an `InsightGroup.id`: the summary of the whole incident. */
  grouped?: boolean;
}

const LOAD_FAILED = "Couldn't load the Mingo summary.";

/** A slow or unavailable summary leaves the existing incident details usable. */
export function IncidentMingoSummary(props: IncidentMingoSummaryProps) {
  if (useLoadingScope()) return <IncidentMingoSummaryCard action={props.action} />;

  return (
    <ContentErrorBoundary
      title="Mingo summary"
      message={LOAD_FAILED}
      resetKey={props.incidentId}
      fallback={retry => <IncidentMingoSummaryCard action={props.action} statusMessage={LOAD_FAILED} onRetry={retry} />}
    >
      <IncidentMingoSummaryLoader {...props} />
    </ContentErrorBoundary>
  );
}

function IncidentMingoSummaryLoader(props: IncidentMingoSummaryProps) {
  return (
    <LoadingSuspense className="contents" status={false}>
      <IncidentMingoSummaryReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentMingoSummaryReader(props: IncidentMingoSummaryProps) {
  if (useLoadingScope()) return <IncidentMingoSummaryCard action={props.action} />;
  return <IncidentMingoSummaryLive {...props} />;
}

function IncidentMingoSummaryLive(props: IncidentMingoSummaryProps) {
  const { incidentId, action, grouped = false } = props;
  const query = grouped ? incidentMingoSummaryGroupQuery : incidentMingoSummaryQuery;
  const retryKey = useRetryKey();
  const { insight } = useLazyLoadQuery<IncidentMingoSummaryQueryType>(
    query,
    { id: incidentId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const state = insight.mingoSummary;
  const pending = state?.status === IncidentMingoSummaryStatus.PENDING;
  const refreshFailed = useIncidentSummaryRefresh(query, props, pending);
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

type MingoSummary = NonNullable<
  NonNullable<IncidentMingoSummaryQueryType['response']['insight']['mingoSummary']>['summary']
>;

/** The lines each text typically takes, which hold its place while the summary is read: the medians of real summaries
 *  at each width. Side by side the risks sit in two narrow columns, so they run longest just above the phone's layout. */
const HEADLINE_LINES: TextLinesByBreakpoint = { phone: 5, md: 4, lg: 4 };
const WHAT_TO_DO_LINES: TextLinesByBreakpoint = { phone: 2, md: 3, lg: 2 };
const RISK_LINES: TextLinesByBreakpoint = { phone: 3, md: 8, lg: 5 };

/** One text of the summary, or in a loading scope the bars that stand for it. */
function SummaryText({ text, lines }: { text?: string; lines: TextLinesByBreakpoint }) {
  return useLoadingScope() ? <TextLinesByBreakpointSkeleton as="span" lines={lines} /> : text;
}

interface IncidentMingoSummaryCardProps {
  summary?: MingoSummary | null;
  action?: ReactNode;
  statusMessage?: string;
  onRetry?: () => void;
}

/** The card. In a loading scope it draws a whole summary: its real labels, with bars for what Mingo wrote. */
function IncidentMingoSummaryCard({ summary, action, statusMessage, onRetry }: IncidentMingoSummaryCardProps) {
  const loading = useLoadingScope();
  const summarized = loading || !!summary;
  if (!summarized && !action && !statusMessage) return null;

  return (
    <section
      aria-label="Mingo incident summary"
      aria-busy={loading || undefined}
      className="overflow-hidden rounded-md border border-ods-border bg-ods-card"
    >
      {summarized && (
        <h2 className="whitespace-pre-line break-words px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] text-ods-text-primary text-h4">
          <SummaryText text={summary?.whatIsWrong} lines={HEADLINE_LINES} />
        </h2>
      )}
      <div className="flex flex-wrap items-center gap-x-[var(--spacing-system-m)] gap-y-[var(--spacing-system-xxs)] px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] text-ods-text-secondary text-h6">
        <span className="flex items-center gap-[var(--spacing-system-xs)]">
          <AgentMark agent="mingo" className="size-4 shrink-0 text-ods-flamingo-cyan" color="currentColor" />
          {summarized ? 'Summarized by Mingo' : 'Mingo summary'}
        </span>
        {loading && <TextLineSkeleton as="span" type="h6" className="w-32" />}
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
      {(summarized || action) && (
        <div className="flex flex-col content-lg:flex-row">
          {summarized && (
            <dl className="grid min-w-0 flex-1 content-md:grid-cols-[2fr_1fr_1fr]">
              {[
                { label: 'What to do', text: summary?.whatToDo, lines: WHAT_TO_DO_LINES },
                { label: 'Risk of doing it', text: summary?.riskIfDone, lines: RISK_LINES },
                { label: 'Risk of not doing it', text: summary?.riskIfNotDone, lines: RISK_LINES },
              ].map(({ label, text, lines }) => (
                <div key={label} className="min-w-0 px-[var(--spacing-system-m)] py-[var(--spacing-system-s)]">
                  <dt className="text-ods-text-secondary text-h6">{label}</dt>
                  <dd className="mt-[var(--spacing-system-xxs)] break-words text-ods-text-primary text-h4">
                    <SummaryText text={text} lines={lines} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {action && (
            <div className="ml-auto shrink-0 self-end px-[var(--spacing-system-m)] py-[var(--spacing-system-s)] content-lg:self-center">
              {action}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
