'use client';

import { RecordChip } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { AUDIT_EVENT_RECORD_TYPE } from '@/app/(app)/logs-page/audit/lib/audit-mingo';
import { useAuditLogGate } from '@/app/hooks/use-audit-log-gate';
import { routes } from '@/lib/routes';

/**
 * An audit event a message names (`[Script deleted](record://audit_event/<eventId>)`), by the name the message gives it.
 * Its page exists only where the audit log is on: a skeleton until the gate answers, then linked, or with no page.
 */
export function AuditEventRecordChip({ id, label }: { id: string; label?: string }) {
  const gate = useAuditLogGate();
  return (
    <RecordChip
      type={AUDIT_EVENT_RECORD_TYPE}
      id={id}
      label={label || 'Audit event'}
      href={gate === 'off' ? null : routes.logs.auditEvent(id)}
      loading={gate === 'loading'}
    />
  );
}
