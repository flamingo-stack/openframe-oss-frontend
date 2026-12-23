'use client';

import { LoadError, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { loadErrorProps } from '@/lib/query-state';

/**
 * Failed-load state for a Software page — the page title redrawn above the
 * error card, since the `PageLayout` that normally carries it lives inside the
 * subtree that threw.
 *
 * Same thing `ContentErrorBoundary`'s own `title` branch does, with one
 * difference that is the whole reason this exists: core's `ErrorState` wraps
 * itself in a hardcoded `p-6` the card cannot opt out of, so the default
 * fallback's card sits 24px further in than the title above it. Taking that
 * padding off the card's outer box puts its left edge on the title's and leaves
 * the same gap under the header the table has. A `-m-6` did that before, and stuck
 * out 8px past a phone's 16px page padding. With `listHref` (a detail page) the title
 * comes with a Back to that list (`PageLoadFailure`, the same frame).
 */
export function softwarePageErrorFallback(title: string, message: string, listHref?: string) {
  // Named rather than an arrow: it returns JSX, so `react/display-name` reads an
  // anonymous one as a component definition with no name.
  return function SoftwarePageError(retry: () => void, state: { isOffline: boolean }): ReactNode {
    // A detail page keeps its Back, so the column's header keeps the section as a link (CU-17tkuw6egnj).
    if (listHref) {
      return (
        <PageLoadFailure title={title} listHref={listHref}>
          <LoadError {...loadErrorProps(state.isOffline, message, retry)} />
        </PageLoadFailure>
      );
    }
    return (
      <PageLayout title={title}>
        <div className="[&>div]:p-0">
          <LoadError {...loadErrorProps(state.isOffline, message, retry)} />
        </div>
      </PageLayout>
    );
  };
}
