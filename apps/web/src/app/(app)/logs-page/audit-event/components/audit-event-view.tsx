'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { BoxArchiveIcon, CheckIcon, Copy02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  LoadError,
  NoData,
  NotFoundError,
  PageLayout,
  Tag,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { auditEventViewQuery as AuditEventViewQueryType } from '@/__generated__/auditEventViewQuery.graphql';
import { JsonPanel } from '@/app/(app)/log-details/components/json-panel';
import { AUDIT_EVENT_CONTEXT_KIND } from '@/app/(app)/mingo/context/context-types';
import { useTrackOpenView } from '@/app/(app)/mingo/context/use-track-open-view';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import { getRelayErrorCodes } from '@/lib/handle-api-error';
import { loadErrorProps } from '@/lib/query-state';
import { auditStartedSession } from '../../audit/lib/audit-chain';
import {
  AUDIT_CHAT_MESSAGE_ACTION,
  AUDIT_EVENT_ARCHIVED,
  AUDIT_EVENT_LOAD_ERROR,
  AUDIT_EVENT_NOT_FOUND,
  type AuditEventMissing,
  auditChatLink,
  auditEventMissing,
  auditOutcomeTag,
} from '../../audit/lib/audit-event-fields';
import { auditActorText, auditEventCopyText } from '../../audit/lib/audit-sentence';
import { formatAuditUtcTime } from '../../audit/lib/audit-time';
import { useShowAuditEventToMingo } from '../../audit/lib/use-audit-mingo';
import { AuditActorBlock } from './audit-actor-block';
import { AuditChainSection } from './audit-chain';
import { readAuditChainDetails } from './audit-chain-fields';
import { AuditDeviceActivityBlock } from './audit-device-activity-block';
import { useAuditEventBack } from './audit-event-back';
import { AuditChangesBlock } from './audit-event-changes';
import { readAuditEventMingo } from './audit-event-mingo';
import { AuditEventReadError, auditEventReadMissing } from './audit-event-read';
import { readAuditEventHeader, readAuditEventRecord } from './audit-event-record';
import { AuditMessageBlock } from './audit-message-block';
import { AuditOutcomeAlertBlock } from './audit-outcome-alert-block';
import { AuditSessionEventsSection } from './audit-session-events';
import { AuditTargetBlock } from './audit-target-block';

/**
 * Everything stored for one event, and the open event's chain row. Reading it records nothing (oss-lib #3476 took the
 * view events out). No event: an error with its code (oss-lib #3358), caught here because the field is nullable; null
 * from a backend before it.
 */
const auditEventViewQuery = graphql`
  query auditEventViewQuery($id: ID!) {
    auditEvent(id: $id) @catch(to: RESULT) {
      ...auditEventRecord_header
      ...auditEventRecord_record
      ...auditChainFields_details
      ...auditOutcomeAlertBlock_event
      ...auditActorBlock_event
      ...auditDeviceActivityBlock_event
      ...auditTargetBlock_event
      ...auditEventChanges_event
      ...auditEventMingo_event
    }
  }
`;

/** The page's name where there is no event to name it (not found, archived, failed). */
export const AUDIT_EVENT_PAGE_TITLE = 'Audit event';
/** A backend before oss-lib #3358 answers null for both, so the page names both. */
const AUDIT_EVENT_NOT_FOUND_OR_ARCHIVED =
  'This event was not found. It may be older than 92 days: older events are in the archive.';

/** A titled page around a state of the page (no event, failed), with its way back ("Logs / Audit log / Audit event"). */
function AuditEventStatePage({ children }: { children: ReactNode }) {
  const backButton = useAuditEventBack();
  return (
    <PageLayout title={AUDIT_EVENT_PAGE_TITLE} backButton={backButton}>
      {children}
    </PageLayout>
  );
}

/** An error card on the title's edge: the negative margin cancels core `ErrorState`'s own padding. */
function ErrorCard({ children }: { children: ReactNode }) {
  return <div className="-m-[var(--spacing-system-lf)]">{children}</div>;
}

/**
 * No event for the id: `archived` and `not-found` from the API's code, `unknown` from a null (older backends). Mingo's
 * dock offers no prompt about it.
 */
function AuditEventMissingPage({ eventId, missing }: { eventId: string; missing: AuditEventMissing | 'unknown' }) {
  useShowAuditEventToMingo({ eventId, event: null });
  return (
    <AuditEventStatePage>
      {missing === 'archived' ? (
        <NoData icon={<BoxArchiveIcon />} title={AUDIT_EVENT_ARCHIVED} className="py-[var(--spacing-system-xxl)]" />
      ) : (
        <ErrorCard>
          <NotFoundError
            message={missing === 'not-found' ? AUDIT_EVENT_NOT_FOUND : AUDIT_EVENT_NOT_FOUND_OR_ARCHIVED}
          />
        </ErrorCard>
      )}
    </AuditEventStatePage>
  );
}

/**
 * What `ContentErrorBoundary` draws when the event's read throws: an archived or unknown id (its code on the error)
 * is that state, never "Couldn't load" with a Retry that cannot help; anything else is the failed read.
 */
export function AuditEventLoadError({
  eventId,
  retry,
  isOffline,
  error,
}: {
  eventId: string;
  retry: () => void;
  isOffline: boolean;
  error: unknown;
}) {
  const missing = auditEventMissing(getRelayErrorCodes(error));
  if (missing) return <AuditEventMissingPage eventId={eventId} missing={missing} />;
  return (
    <AuditEventStatePage>
      <ErrorCard>
        <LoadError {...loadErrorProps(isOffline, AUDIT_EVENT_LOAD_ERROR, retry)} />
      </ErrorCard>
    </AuditEventStatePage>
  );
}

/** One audit event: its read, with the page drawing its own loading form in the boundary's scope. */
export function AuditEventView({ eventId }: { eventId: string }) {
  return (
    <LoadingSuspense label="Loading the audit event">
      <AuditEventReader eventId={eventId} />
    </LoadingSuspense>
  );
}

/** In a loading scope (the boundary's fallback, or the gate still unanswered) it draws the page and reads nothing. */
function AuditEventReader({ eventId }: { eventId: string }) {
  if (useLoadingScope()) return <AuditEventPage event={null} />;
  return <AuditEventContent eventId={eventId} />;
}

function AuditEventContent({ eventId }: { eventId: string }) {
  const retryKey = useRetryKey();
  const { auditEvent } = useLazyLoadQuery<AuditEventViewQueryType>(
    auditEventViewQuery,
    { id: eventId },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  if (!auditEvent.ok) {
    const missing = auditEventReadMissing(auditEvent.errors);
    // Any other error is a failed read: the boundary draws it with its Retry.
    if (!missing) throw new AuditEventReadError(auditEvent.errors);
    return <AuditEventMissingPage eventId={eventId} missing={missing} />;
  }
  if (!auditEvent.value) return <AuditEventMissingPage eventId={eventId} missing="unknown" />;
  return <AuditEventPage event={auditEvent.value} />;
}

/** The event, as the read answers it: what the page's parts read their fields from. */
type AuditEventRef = NonNullable<Extract<AuditEventViewQueryType['response']['auditEvent'], { ok: true }>['value']>;

/**
 * The event page (brief 5.3); `event` null while it is read, every part drawing its own loading form. Its way back is
 * Back and the header's "Logs / Audit log / <action>" (`useAuditEventBack`).
 */
function AuditEventPage({ event }: { event: AuditEventRef | null }) {
  const backButton = useAuditEventBack();
  const header = event ? readAuditEventHeader(event) : null;
  const record = event ? readAuditEventRecord(event) : null;
  const chainRow = event ? readAuditChainDetails(event) : null;
  const actor = header ? auditActorText(header) : null;
  const subtitle = header ? [actor, formatAuditUtcTime(header.occurredAt)].filter(Boolean).join(' · ') : '';
  const outcome = header ? auditOutcomeTag(header.outcome) : null;
  const isChatMessage = header?.action === AUDIT_CHAT_MESSAGE_ACTION;
  const mingo = event ? readAuditEventMingo(event) : null;
  useShowAuditEventToMingo(mingo ? { eventId: mingo.eventId, event: mingo } : null);
  useTrackOpenView(
    mingo
      ? { type: AUDIT_EVENT_CONTEXT_KIND, id: mingo.eventId, label: mingo.actionLabel || AUDIT_EVENT_PAGE_TITLE }
      : null,
    { loading: !mingo },
  );
  const { copy, copied } = useCopyToClipboard({
    successDescription: 'Event details copied to clipboard',
    errorDescription: 'Unable to copy the event details',
  });

  return (
    <PageLayout
      title={header?.actionLabel ?? ''}
      backButton={backButton}
      subtitle={subtitle}
      subtitleRow="while-loading"
      titleAdornment={<Tag label={outcome?.label ?? ''} variant={outcome?.variant} />}
      actions={[
        {
          label: 'Copy Event Details',
          variant: 'outline',
          disabled: !header,
          onClick: () => {
            if (header) void copy(auditEventCopyText(header));
          },
          icon: copied ? <CheckIcon className="h-6 w-6 text-ods-success" /> : <Copy02Icon className="h-6 w-6" />,
        },
      ]}
    >
      <AuditOutcomeAlertBlock eventRef={event} />
      {header && isChatMessage && <AuditMessageBlock link={auditChatLink(header)} />}
      {chainRow && <AuditChainSection open={chainRow} />}
      {chainRow && <AuditSessionEventsSection open={chainRow} />}
      {event && chainRow && auditStartedSession(chainRow) && <AuditDeviceActivityBlock eventRef={event} />}
      <AuditActorBlock eventRef={event} actor={actor} />
      <AuditTargetBlock eventRef={event} />
      <AuditChangesBlock eventRef={event} />
      <JsonPanel title="Details" value={record ? (record.details ?? {}) : null} />
      <JsonPanel title="Full Record" value={record} />
    </PageLayout>
  );
}
