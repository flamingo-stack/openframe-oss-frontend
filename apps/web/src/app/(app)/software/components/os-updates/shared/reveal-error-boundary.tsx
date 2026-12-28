'use client';

import { type ReactNode, useState } from 'react';
import { ContentErrorBoundary } from '@/app/components/shared';
import { useRevealWait } from '@/app/components/shared/reveal-together';

interface RevealErrorBoundaryProps {
  /** The section's part of the page's `RevealTogether`. */
  revealId: string;
  message: string;
  /** What the section reads by: a change clears a failed read. */
  resetKey: string;
  children: ReactNode;
}

/**
 * A section of a `RevealTogether` page whose failed read stays its own: the error and its Retry replace the section,
 * and the page's other sections stop waiting for it.
 */
export function RevealErrorBoundary({ revealId, message, resetKey, children }: RevealErrorBoundaryProps) {
  const [failed, setFailed] = useState(false);
  useRevealWait(revealId, !failed);
  return (
    <ContentErrorBoundary message={message} resetKey={resetKey} onError={() => setFailed(true)}>
      {children}
    </ContentErrorBoundary>
  );
}
