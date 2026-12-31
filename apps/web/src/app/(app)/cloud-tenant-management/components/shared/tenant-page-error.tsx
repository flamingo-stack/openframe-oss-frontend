'use client';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { RecordLoadError } from '@/app/components/shared/record-load-error';
import type { PageRecord } from '@/app/hooks/use-is-record-missing';

/**
 * Failed-load state for a Cloud Tenant Management page: the title redrawn over the error card, since the
 * layout that carries it is inside what threw. The negative margin cancels core `ErrorState`'s 24px padding.
 * `className` is the layout's own, e.g. `EMBEDDED_PAGE_OFFSET` for a view drawn inside another page's tab. With
 * `subPage` (a page below its section's) the title keeps its breadcrumbs (`PageLoadFailure`, the same frame), and
 * with `record` a record out of a limited person's reach reads "… not found".
 */
export function tenantPageErrorFallback(
  title: string,
  message: string,
  className?: string,
  subPage?: boolean,
  record?: PageRecord,
) {
  return function TenantPageError(
    retry: () => void,
    { isOffline, error }: { isOffline: boolean; error?: unknown },
  ): ReactNode {
    const card = (
      <RecordLoadError error={error} isOffline={isOffline} record={record} message={message} onRetry={retry} />
    );
    // A page below its section's keeps the section as a link in the header (CU-17tkuw6egnj).
    if (subPage) {
      return (
        <PageLoadFailure title={title} className={className}>
          {card}
        </PageLoadFailure>
      );
    }
    return (
      <PageLayout title={title} className={className}>
        <div className="-m-[var(--spacing-system-lf)]">{card}</div>
      </PageLayout>
    );
  };
}
