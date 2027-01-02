'use client';

import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';

export interface PageLoadFailureProps {
  /**
   * The page's title while it has no record to name it by: its own title where it has one ("Script Execution
   * Details"), else what the record is ("Policy"). The header's crumb unless the page names its own
   * (`useColumnParents` `current`, "Edit").
   */
  title: string;
  /** The levels the page names between its section and itself, when it does not register them (`useColumnParents`). */
  levels?: readonly PageBreadcrumbParent[];
  /** The page's own `PageLayout` class, so the card sits where the page's content does. */
  className?: string;
  /** The error card: `LoadError` or `NotFoundError`. */
  children: ReactNode;
}

/**
 * A detail or edit page whose record failed to load (CU-17tkuw6egnj): the error card under the page's title and
 * breadcrumbs. The title is what hands the page to its column's header (`TitleBlock`), so the header keeps the section as a
 * link back to its list and draws the page's crumb after it; a bare error card hands nothing, and the header drew the
 * section as the page itself, with no way back. Core `ErrorState`'s 24px frame is taken off its outer box, so the card
 * lines up with the title. A negative margin did that before, and stuck out 8px past a phone's 16px page padding.
 */
export function PageLoadFailure({ title, levels = [], className, children }: PageLoadFailureProps) {
  return (
    <PageLayout title={title} breadcrumbs={levels} className={className}>
      <div className="[&>div]:p-0">{children}</div>
    </PageLayout>
  );
}
