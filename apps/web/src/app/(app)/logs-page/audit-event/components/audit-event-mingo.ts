import { graphql, readInlineData } from 'react-relay';
import type { auditEventMingo_event$key } from '@/__generated__/auditEventMingo_event.graphql';
import { AuditOutcome } from '@/generated/schema-enums';
import { knownValue } from '@/lib/exhaustive-map';
import type { AuditEventMingoFacts } from '../../audit/lib/audit-mingo';

/** What the dock's prompts read of the open event (`useAuditQuickActions`). */
export const auditEventMingoFragment = graphql`
  fragment auditEventMingo_event on AuditEventDetails @inline {
    eventId
    actionLabel
    outcome
    hasFailures
  }
`;

export function readAuditEventMingo(ref: auditEventMingo_event$key): AuditEventMingoFacts {
  const event = readInlineData(auditEventMingoFragment, ref);
  return {
    eventId: event.eventId,
    actionLabel: event.actionLabel,
    outcome: knownValue(AuditOutcome, event.outcome),
    hasFailures: event.hasFailures,
  };
}
