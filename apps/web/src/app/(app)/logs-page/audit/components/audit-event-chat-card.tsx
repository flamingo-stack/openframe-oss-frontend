'use client';

import { LoadingSuspense, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { NavLinkAnchorViaRuntime } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { AlertTriangleIcon, Chevron02RightIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Tag, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { auditEventChatCardQuery as AuditEventChatCardQueryType } from '@/__generated__/auditEventChatCardQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { useAuditLogGate } from '@/app/hooks/use-audit-log-gate';
import { AuditActorType } from '@/generated/schema-enums';
import { knownValue } from '@/lib/exhaustive-map';
import { formatDateTime } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import { readAuditChainDetails } from '../../audit-event/components/audit-chain-fields';
import { auditEventReadMissing } from '../../audit-event/components/audit-event-read';
import {
  AUDIT_EVENT_ARCHIVED,
  AUDIT_EVENT_LOAD_ERROR,
  AUDIT_EVENT_NOT_FOUND,
  AUDIT_HAS_FAILURES_HINT,
  auditOutcomeTag,
} from '../lib/audit-event-fields';
import { auditActorIcon } from './audit-actor-icon';

/** The event a card in Mingo's answer names, as its row reads it. */
const auditEventChatCardQuery = graphql`
  query auditEventChatCardQuery($id: ID!) {
    auditEvent(id: $id) @catch(to: RESULT) {
      actorType
      hasFailures
      ...auditChainFields_details
    }
  }
`;

const CARD_CLASS =
  'flex items-center gap-[var(--spacing-system-s)] rounded-[6px] border border-ods-border bg-ods-card px-[var(--spacing-system-sf)] py-[var(--spacing-system-xsf)]';
const LINK_CLASS =
  'block rounded-[6px] transition-colors hover:bg-ods-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ods-accent';

/** The card's box, with the chevron at its end: the same for a loaded card and for its loading form. */
function CardBox({ busy, children }: { busy?: boolean; children: ReactNode }) {
  return (
    <div className={CARD_CLASS} aria-busy={busy}>
      {children}
      <Chevron02RightIcon aria-hidden className="size-4 shrink-0 text-ods-text-secondary" />
    </div>
  );
}

/** The card's frame: a link to the event's page, through the chat's navigation (the panel closes on a same-tab open). */
function CardLink({ eventId, label, children }: { eventId: string; label: string; children: ReactNode }) {
  return (
    <NavLinkAnchorViaRuntime href={routes.logs.auditEvent(eventId)} className={LINK_CLASS} aria-label={label}>
      <CardBox>{children}</CardBox>
    </NavLinkAnchorViaRuntime>
  );
}

/** A card with no event to show (archived, not found, a failed read): its words, and the event's page all the same. */
function CardNote({ eventId, text }: { eventId: string; text: string }) {
  return (
    <CardLink eventId={eventId} label={text}>
      <span className="min-w-0 flex-1 text-ods-text-secondary text-h6">{text}</span>
    </CardLink>
  );
}

/**
 * An audit event in Mingo's answer (brief 5.7, "Ask the log"): the event's row as the log lists it, the action with the
 * warning triangle when something it started failed, when and who, and how it ended. It opens the event's page. Loaded
 * by its stored id (`record://auditEvent/<eventId>`); drawn only where the audit log is on.
 */
export function AuditEventChatCard({ eventId }: { eventId: string }) {
  const gate = useAuditLogGate();
  if (gate === 'off') return null;
  return (
    <ContentErrorBoundary
      label="AuditEventChatCard"
      resetKey={eventId}
      fallback={() => <CardNote eventId={eventId} text={AUDIT_EVENT_LOAD_ERROR} />}
    >
      <AuditEventChatCardBody eventId={eventId} loading={gate === 'loading'} />
    </ContentErrorBoundary>
  );
}

/** The card while its event is read: the reader draws its own loading form in the boundary's scope. */
function AuditEventChatCardBody({ eventId, loading }: { eventId: string; loading: boolean }) {
  return (
    <LoadingSuspense label="Loading the audit event">
      <AuditEventChatCardReader eventId={eventId} loading={loading} />
    </LoadingSuspense>
  );
}

function AuditEventChatCardReader({ eventId, loading }: { eventId: string; loading: boolean }) {
  if (useLoadingScope() || loading) {
    return (
      <CardBox busy>
        <div className="flex min-w-0 flex-1 flex-col">
          <TextLineSkeleton type="h4" className="w-1/2" />
          <TextLineSkeleton type="h6" className="w-3/4" />
        </div>
        <Tag label="" size="stamp" loading />
      </CardBox>
    );
  }
  return <AuditEventChatCardContent eventId={eventId} />;
}

function AuditEventChatCardContent({ eventId }: { eventId: string }) {
  const retryKey = useRetryKey();
  const { auditEvent } = useLazyLoadQuery<AuditEventChatCardQueryType>(
    auditEventChatCardQuery,
    { id: eventId },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  if (!auditEvent.ok) {
    const missing = auditEventReadMissing(auditEvent.errors);
    if (missing === 'archived') return <CardNote eventId={eventId} text={AUDIT_EVENT_ARCHIVED} />;
    if (missing === 'not-found') return <CardNote eventId={eventId} text={AUDIT_EVENT_NOT_FOUND} />;
    return <CardNote eventId={eventId} text={AUDIT_EVENT_LOAD_ERROR} />;
  }
  if (!auditEvent.value) return <CardNote eventId={eventId} text={AUDIT_EVENT_NOT_FOUND} />;

  const event = auditEvent.value;
  const row = readAuditChainDetails(event);
  const outcome = auditOutcomeTag(row.outcome);
  const actor = [row.actor.primary, row.actor.secondary].filter(Boolean).join(' ');
  const when = formatDateTime(row.occurredAt);
  const icon = auditActorIcon(knownValue(AuditActorType, event.actorType));
  // The link's name is all a screen reader hears of the card, so the failures go into it, not on the triangle.
  const label = [row.actionLabel, event.hasFailures && AUDIT_HAS_FAILURES_HINT, outcome.label, actor, when]
    .filter(Boolean)
    .join(', ');
  return (
    <CardLink eventId={row.eventId} label={label}>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-[var(--spacing-system-xxs)]">
          <span className="min-w-0 truncate text-ods-text-primary text-h4">{row.actionLabel}</span>
          {event.hasFailures && <AlertTriangleIcon aria-hidden className="size-4 shrink-0 text-ods-warning" />}
        </span>
        <span className="flex min-w-0 items-center gap-[var(--spacing-system-xxs)] text-ods-text-secondary text-h6">
          <span className="shrink-0 whitespace-nowrap tabular-nums">{when}</span>
          {actor && (
            <>
              <span aria-hidden>·</span>
              {icon && <span className="flex shrink-0">{icon}</span>}
              <span className="min-w-0 truncate">{actor}</span>
            </>
          )}
        </span>
      </div>
      <Tag label={outcome.label} variant={outcome.variant} size="stamp" />
    </CardLink>
  );
}
