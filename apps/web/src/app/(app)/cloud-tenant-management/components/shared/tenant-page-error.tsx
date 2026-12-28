'use client';

import { LoadError, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { loadErrorProps } from '@/lib/query-state';

/**
 * Failed-load state for a Cloud Tenant Management page: the title redrawn over the error card, since the
 * layout that carries it is inside what threw. The negative margin cancels core `ErrorState`'s 24px padding.
 * `className` is the layout's own, e.g. `EMBEDDED_PAGE_OFFSET` for a view drawn inside another page's tab. With
 * `listHref` (a page below a list) the title comes with a Back to that list (`PageLoadFailure`, the same frame).
 */
export function tenantPageErrorFallback(title: string, message: string, className?: string, listHref?: string) {
  return function TenantPageError(retry: () => void, state: { isOffline: boolean }): ReactNode {
    // A detail page keeps its Back, so the column's header keeps the section as a link (CU-17tkuw6egnj).
    if (listHref) {
      return (
        <PageLoadFailure title={title} listHref={listHref} className={className}>
          <LoadError {...loadErrorProps(state.isOffline, message, retry)} />
        </PageLoadFailure>
      );
    }
    return (
      <PageLayout title={title} className={className}>
        <div className="-m-[var(--spacing-system-lf)]">
          <LoadError {...loadErrorProps(state.isOffline, message, retry)} />
        </div>
      </PageLayout>
    );
  };
}
