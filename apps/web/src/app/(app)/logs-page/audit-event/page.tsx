'use client';

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound } from 'next/navigation';
import { ContentErrorBoundary } from '@/app/components/shared';
import { useAuditLogGate } from '@/app/hooks/use-audit-log-gate';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { routes } from '@/lib/routes';
import { AuditEventLoadError, AuditEventView } from './components/audit-event-view';

export default function AuditEventPage() {
  const gate = useAuditLogGate();
  // A missing `?id=` goes back to the list instead of asking the API for "".
  const id = useRequiredIdParam(routes.logs.root({ tab: 'audit' }));

  // Same gate as the list's tab: only a definitive "off" 404s (`notFound()` throws, see `use-feature-flag.ts`).
  if (gate === 'off') {
    notFound();
  }
  if (id === null) {
    return null;
  }

  return (
    // The page padding is outside the boundary, so a failed read keeps its title indented.
    <div className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]">
      <ContentErrorBoundary
        label="AuditEvent"
        resetKey={id}
        fallback={(retry, { isOffline, error }) => (
          <AuditEventLoadError eventId={id} retry={retry} isOffline={isOffline} error={error} />
        )}
      >
        {/* While the flag is unanswered the page draws itself in a loading scope and reads nothing. */}
        <LoadingWhen loading={gate === 'loading'}>
          <AuditEventView key={id} eventId={id} />
        </LoadingWhen>
      </ContentErrorBoundary>
    </div>
  );
}
