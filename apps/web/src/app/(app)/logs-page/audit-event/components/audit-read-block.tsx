'use client';

import { LoadingSuspense, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { ContentErrorBoundary } from '@/app/components/shared/content-error-boundary';
import { SectionLoadError } from '@/app/components/shared/section-load-error';
import { loadErrorProps } from '@/lib/query-state';
import { AUDIT_EVENT_CARD_CLASS, AuditEventBlock } from './audit-event-block';

interface AuditReadBlockProps {
  title: string;
  /** The error boundary's name in the reports. */
  label: string;
  /** The open event: another one starts the block over. */
  eventId: string;
  loadingLabel: string;
  errorMessage: string;
  /** How many rows the block typically has, drawn as bars while it is read. */
  skeletonLines: number;
  /** What reads and draws the block's content. */
  children: ReactNode;
}

/**
 * A block of the event page that reads on its own (the chain, a session's events), inside its own error boundary: a
 * failed read costs the block only, never the page. Left out for some events, so the page's loading form has none.
 */
export function AuditReadBlock({
  title,
  label,
  eventId,
  loadingLabel,
  errorMessage,
  skeletonLines,
  children,
}: AuditReadBlockProps) {
  return (
    <AuditEventBlock title={title} data-loading-optional>
      <div className={AUDIT_EVENT_CARD_CLASS}>
        <ContentErrorBoundary
          label={label}
          resetKey={eventId}
          // Quiet, inside the block: the rest of the page stays as it is.
          fallback={(retry, { isOffline }) => <SectionLoadError {...loadErrorProps(isOffline, errorMessage, retry)} />}
        >
          <AuditReadBlockBody loadingLabel={loadingLabel} skeletonLines={skeletonLines}>
            {children}
          </AuditReadBlockBody>
        </ContentErrorBoundary>
      </div>
    </AuditEventBlock>
  );
}

function AuditReadBlockBody({
  loadingLabel,
  skeletonLines,
  children,
}: Pick<AuditReadBlockProps, 'loadingLabel' | 'skeletonLines' | 'children'>) {
  return (
    <LoadingSuspense label={loadingLabel}>
      <AuditReadBlockContent skeletonLines={skeletonLines}>{children}</AuditReadBlockContent>
    </LoadingSuspense>
  );
}

/** In a loading scope (its boundary's fallback) it draws the caption's and the rows' lines, and reads nothing. */
function AuditReadBlockContent({ skeletonLines, children }: Pick<AuditReadBlockProps, 'skeletonLines' | 'children'>) {
  if (useLoadingScope()) {
    return (
      <div className="flex flex-col gap-[var(--spacing-system-s)]">
        <TextLineSkeleton type="h6" className="w-64 max-w-full" />
        <TextLineSkeleton type="h4" lines={skeletonLines} />
      </div>
    );
  }
  return children;
}
