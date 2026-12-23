'use client';

import { useState } from 'react';
import { AuditLogList } from '@/app/(app)/logs-page/audit/components/audit-log-list';
import {
  SESSION_PAST_RETENTION_NOTE,
  sessionAuditPlace,
  sessionPastRetention,
} from '@/app/(app)/logs-page/audit/lib/audit-place';
import { useAuditLogGate } from '@/app/hooks/use-audit-log-gate';

interface RecordingAuditSectionProps {
  /** The session's id (`RemoteSessionRecording.id`): its events name it, as their target or as the session they were done in. */
  sessionId: string;
  /** When the session started (an ISO instant): past the retention its own events are gone. */
  startedAt: string;
}

/**
 * The recording page's "Audit Log": the audit events of this session (its start and end, the recording played,
 * downloaded, kept, released, and what was done inside it on the device), each opening its event page. Left out, title
 * included, while the session has none; a session older than the retention keeps it, with the line that says where its
 * events went. Nothing at all where the audit log is off, and while its gate is read (`useAuditLogGate`).
 */
export function RecordingAuditSection({ sessionId, startedAt }: RecordingAuditSectionProps) {
  const auditGate = useAuditLogGate();
  // "Now" once per page: the retention line does not come and go while the page is open.
  const [openedAt] = useState(() => Date.now());
  if (auditGate !== 'on') return null;
  const pastRetention = sessionPastRetention(startedAt, openedAt);
  return (
    <AuditLogList
      place={sessionAuditPlace(sessionId, { keepWhenEmpty: pastRetention })}
      className="pt-[var(--spacing-system-l)]"
      header={
        <>
          <h2 className="truncate text-ods-text-primary text-h2">Audit Log</h2>
          {pastRetention && <p className="text-ods-text-secondary text-h6">{SESSION_PAST_RETENTION_NOTE}</p>}
        </>
      }
    />
  );
}
