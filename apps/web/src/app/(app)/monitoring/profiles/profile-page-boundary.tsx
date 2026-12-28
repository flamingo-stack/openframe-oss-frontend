'use client';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { ContentErrorBoundary, SectionLoadError } from '@/app/components/shared';
import { useSafeBack } from '@/app/hooks/use-safe-back';

/** The profile the page asked for is gone (deleted, or never there): thrown by the page that read it. */
export class ProfileUnavailableError extends Error {
  constructor() {
    super('Configuration profile unavailable.');
  }
}

/**
 * A profile page's failed read, drawn on the page it failed on: its title and back button stay, so the user still
 * knows which page broke and how to leave it.
 */
export function ProfilePageBoundary({
  title,
  back: backTo,
  message,
  resetKey,
  children,
}: {
  title: string;
  back: { label: string; href: string };
  message: string;
  resetKey: string;
  children: ReactNode;
}) {
  const back = useSafeBack(backTo.href);
  return (
    <ContentErrorBoundary
      resetKey={resetKey}
      message={message}
      fallback={(retry, { error }) => (
        <PageLayout title={title} backButton={{ label: backTo.label, onClick: back }}>
          <SectionLoadError
            message={error instanceof ProfileUnavailableError ? error.message : message}
            onRetry={retry}
          />
        </PageLayout>
      )}
    >
      {children}
    </ContentErrorBoundary>
  );
}
