import { graphql, readInlineData } from 'react-relay';
import type {
  auditEventRecord_header$data,
  auditEventRecord_header$key,
} from '@/__generated__/auditEventRecord_header.graphql';
import type { auditEventRecord_record$key } from '@/__generated__/auditEventRecord_record.graphql';
import { AuditActorType } from '@/generated/schema-enums';
import { knownValue } from '@/lib/exhaustive-map';
import { auditFullRecord } from '../../audit/lib/audit-event-fields';
import type { AuditSentenceFields } from '../../audit/lib/audit-sentence';

/** What the event page's header reads: the title, the subtitle, the sentence Copy Event Details puts together. */
export const auditEventRecordHeaderFragment = graphql`
  fragment auditEventRecord_header on AuditEventDetails @inline {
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
    targetType
    targetTypeLabel
    targetId
    targetName
    organizationId
    organizationName
    organization {
      name
    }
    deviceId
    deviceName
    device {
      displayName
      hostname
    }
  }
`;

/** Every field of the stored record (the Full record panel), named as the API names them. */
export const auditEventRecordFragment = graphql`
  fragment auditEventRecord_record on AuditEventDetails @inline {
    eventId
    schemaVersion
    occurredAt
    action
    outcome
    reason
    actorType
    actorId
    actorName
    actorEmail
    actorRoles
    onBehalfOfId
    onBehalfOfName
    approverId
    approverName
    originTool
    sourceIp
    userAgent
    sessionId
    correlationId
    parentEventId
    rootEventId
    tenantId
    organizationId
    organizationName
    deviceId
    deviceName
    targetType
    targetId
    targetName
    details
    changes
  }
`;

/** The header's fields: the sentence's, and the action's code (the title when there is no label). */
export type AuditEventHeader = AuditSentenceFields & Pick<auditEventRecord_header$data, 'action'>;

export function readAuditEventHeader(ref: auditEventRecord_header$key): AuditEventHeader {
  const event = readInlineData(auditEventRecordHeaderFragment, ref);
  return {
    eventId: event.eventId,
    occurredAt: event.occurredAt,
    action: event.action,
    actionLabel: event.actionLabel.trim() || event.action,
    outcome: event.outcome,
    reason: event.reason,
    // An actor type this build does not know reads as a person: the name, else the email (as in the list).
    actorType: knownValue(AuditActorType, event.actorType) ?? AuditActorType.USER,
    actorName: event.actorName,
    actorEmail: event.actorEmail,
    onBehalfOfName: event.onBehalfOfName,
    targetType: event.targetType,
    targetTypeLabel: event.targetTypeLabel,
    targetId: event.targetId,
    targetName: event.targetName,
    organizationId: event.organizationId,
    organizationName: event.organizationName,
    organization: event.organization && { name: event.organization.name },
    deviceId: event.deviceId,
    deviceName: event.deviceName,
    device: event.device && { displayName: event.device.displayName, hostname: event.device.hostname },
  };
}

/** The Full record: the stored fields in the backend's order, without what the API adds around the record. */
export function readAuditEventRecord(ref: auditEventRecord_record$key): ReturnType<typeof auditFullRecord> {
  const event = readInlineData(auditEventRecordFragment, ref);
  return auditFullRecord({
    eventId: event.eventId,
    schemaVersion: event.schemaVersion,
    occurredAt: event.occurredAt,
    action: event.action,
    outcome: event.outcome,
    reason: event.reason,
    actorType: event.actorType,
    actorId: event.actorId,
    actorName: event.actorName,
    actorEmail: event.actorEmail,
    actorRoles: event.actorRoles,
    onBehalfOfId: event.onBehalfOfId,
    onBehalfOfName: event.onBehalfOfName,
    approverId: event.approverId,
    approverName: event.approverName,
    originTool: event.originTool,
    sourceIp: event.sourceIp,
    userAgent: event.userAgent,
    sessionId: event.sessionId,
    correlationId: event.correlationId,
    parentEventId: event.parentEventId,
    rootEventId: event.rootEventId,
    tenantId: event.tenantId,
    organizationId: event.organizationId,
    organizationName: event.organizationName,
    deviceId: event.deviceId,
    deviceName: event.deviceName,
    targetType: event.targetType,
    targetId: event.targetId,
    targetName: event.targetName,
    details: event.details,
    changes: event.changes,
  });
}
