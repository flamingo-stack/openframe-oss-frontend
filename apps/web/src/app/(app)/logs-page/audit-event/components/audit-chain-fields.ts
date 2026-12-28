import { graphql, readInlineData } from 'react-relay';
import type {
  auditChainFields_details$data,
  auditChainFields_details$key,
} from '@/__generated__/auditChainFields_details.graphql';
import type {
  auditChainFields_event$data,
  auditChainFields_event$key,
} from '@/__generated__/auditChainFields_event.graphql';
import { AuditActorType } from '@/generated/schema-enums';
import { knownValue } from '@/lib/exhaustive-map';
import { auditActorDisplay } from '../../audit/lib/audit-actor';
import type { AuditChainRow } from '../../audit/lib/audit-chain';

/**
 * A chain row's fields, once per type the chain reads: a level's rows are `AuditEvent`s (`auditEvents`), the open event
 * and its ancestors `AuditEventDetails` (`auditEvent`). The two selections are the same; both map onto one row.
 */
export const auditChainFieldsEventFragment = graphql`
  fragment auditChainFields_event on AuditEvent @inline {
    eventId
    occurredAt
    action
    actionLabel
    outcome
    reason
    actorType
    actorName
    actorEmail
    onBehalfOfName
    deviceName
    device {
      displayName
      hostname
    }
    parentEventId
    rootEventId
    childCount
    targetType
    targetTypeLabel
    targetId
    targetName
  }
`;

export const auditChainFieldsDetailsFragment = graphql`
  fragment auditChainFields_details on AuditEventDetails @inline {
    eventId
    occurredAt
    action
    actionLabel
    outcome
    reason
    actorType
    actorName
    actorEmail
    onBehalfOfName
    deviceName
    device {
      displayName
      hostname
    }
    parentEventId
    rootEventId
    childCount
    targetType
    targetTypeLabel
    targetId
    targetName
  }
`;

function toChainRow(event: auditChainFields_event$data | auditChainFields_details$data): AuditChainRow {
  return {
    eventId: event.eventId,
    occurredAt: event.occurredAt,
    action: event.action,
    actionLabel: event.actionLabel.trim() || event.eventId,
    outcome: event.outcome,
    reason: event.reason?.trim() || null,
    actor: auditActorDisplay({
      // An actor type this build does not know reads as a person: the name, else the email (as in the list).
      actorType: knownValue(AuditActorType, event.actorType) ?? AuditActorType.USER,
      actorName: event.actorName,
      actorEmail: event.actorEmail,
      onBehalfOfName: event.onBehalfOfName,
      device: event.device && { displayName: event.device.displayName, hostname: event.device.hostname },
      deviceName: event.deviceName,
    }),
    parentEventId: event.parentEventId ?? null,
    rootEventId: event.rootEventId ?? null,
    childCount: event.childCount,
    targetType: event.targetType ?? null,
    targetTypeLabel: event.targetTypeLabel ?? null,
    targetId: event.targetId?.trim() || null,
    target: event.targetName?.trim() || event.targetId?.trim() || null,
  };
}

/** A level's row (`auditEvents`). */
export function readAuditChainEvent(ref: auditChainFields_event$key): AuditChainRow {
  return toChainRow(readInlineData(auditChainFieldsEventFragment, ref));
}

/** The open event or an ancestor (`auditEvent`). */
export function readAuditChainDetails(ref: auditChainFields_details$key): AuditChainRow {
  return toChainRow(readInlineData(auditChainFieldsDetailsFragment, ref));
}
