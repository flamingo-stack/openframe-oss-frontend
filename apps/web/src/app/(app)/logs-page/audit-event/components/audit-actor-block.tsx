'use client';

import { graphql, useFragment } from 'react-relay';
import type { auditActorBlock_event$key } from '@/__generated__/auditActorBlock_event.graphql';
import { presentationFor } from '@/lib/exhaustive-map';
import { AUDIT_ACTOR_TYPE_LABELS } from '../../audit/lib/audit-actor';
import { auditApprovedBy } from '../../audit/lib/audit-event-fields';
import { AUDIT_EVENT_CARD_CLASS, AUDIT_EVENT_FIELDS_CLASS, AuditEventBlock } from './audit-event-block';
import { AuditEventField } from './audit-event-field';

const actorFragment = graphql`
  fragment auditActorBlock_event on AuditEventDetails {
    actorType
    actorEmail
    onBehalfOfName
    sessionId
    sourceIp
    approverName
    details
  }
`;

/**
 * Actor (brief 5.3): who did it, on whose behalf, from where, approved by whom. `actor`: the actor's line, as the
 * header writes it. Roles stay hidden until RBAC. A null reference is the event still being read: a bar per value,
 * the labels real.
 */
export function AuditActorBlock({
  eventRef,
  actor,
}: {
  eventRef: auditActorBlock_event$key | null;
  actor: string | null;
}) {
  const event = useFragment(actorFragment, eventRef);
  return (
    <AuditEventBlock title="Actor">
      <div className={`${AUDIT_EVENT_CARD_CLASS} ${AUDIT_EVENT_FIELDS_CLASS}`}>
        <AuditEventField label="Actor" value={actor} />
        <AuditEventField
          label="Actor type"
          value={event ? (presentationFor(AUDIT_ACTOR_TYPE_LABELS, event.actorType) ?? event.actorType) : null}
        />
        <AuditEventField label="Email" value={event?.actorEmail} />
        <AuditEventField label="On behalf of" value={event?.onBehalfOfName} />
        <AuditEventField label="Session" value={event?.sessionId} />
        <AuditEventField label="IP address" value={event?.sourceIp} />
        <AuditEventField
          label="Approved by"
          value={event ? auditApprovedBy(event.approverName, event.details) : null}
        />
      </div>
    </AuditEventBlock>
  );
}
