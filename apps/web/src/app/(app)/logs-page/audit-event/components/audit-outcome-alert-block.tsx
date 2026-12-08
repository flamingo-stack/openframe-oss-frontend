'use client';

import { graphql, useFragment } from 'react-relay';
import type { auditOutcomeAlertBlock_event$key } from '@/__generated__/auditOutcomeAlertBlock_event.graphql';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { auditOutcomeAlert } from '../../audit/lib/audit-event-fields';

const alertFragment = graphql`
  fragment auditOutcomeAlertBlock_event on AuditEventDetails {
    outcome
    reason
  }
`;

/**
 * On FAILURE (a retry may help) or REFUSED (it will not), the alert with the reason. A null reference is the event still
 * being read: nothing is drawn until it is.
 */
export function AuditOutcomeAlertBlock({ eventRef }: { eventRef: auditOutcomeAlertBlock_event$key | null }) {
  const event = useFragment(alertFragment, eventRef);
  const alert = event ? auditOutcomeAlert(event.outcome, event.reason) : null;
  if (!alert) return null;
  return (
    <AttentionAlert
      variant={alert.variant}
      title={alert.title}
      description={alert.lines.map(line => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
      data-loading-optional
    />
  );
}
