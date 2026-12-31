'use client';

import { NotFoundError, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { ContentErrorBoundary, PageLoadFailure, SectionLoadError } from '@/app/components/shared';
import { MDM_PROFILE_RECORD } from '@/app/components/shared/page-records';
import { useIsRecordMissing } from '@/app/hooks/use-is-record-missing';
import { MissingRecordError } from '@/lib/missing-record';

const PROFILE_UNAVAILABLE = 'Configuration profile unavailable.';

/** The profile could not be shown: thrown by the page that read it, with the errors of the field when it has some. */
export class ProfileUnavailableError extends Error {
  readonly source: { errors: readonly unknown[] } | undefined;

  constructor(errors?: readonly unknown[]) {
    super(PROFILE_UNAVAILABLE);
    this.source = errors && { errors };
  }
}

type ProfileRead<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly errors: readonly unknown[] };

/**
 * The profile of a caught `mdmProfile(id)`. The field is nullable, so a read that failed also arrives as `null`: the
 * profile is gone (deleted, or never there) only when no error came with it.
 */
export function foundProfile<T>(read: ProfileRead<T | null | undefined>): T {
  if (!read.ok) throw new ProfileUnavailableError(read.errors);
  if (read.value === null || read.value === undefined) throw new MissingRecordError(PROFILE_UNAVAILABLE);
  return read.value;
}

const isUnavailable = (error: unknown) =>
  error instanceof ProfileUnavailableError || error instanceof MissingRecordError;

/**
 * A profile page's failed read, drawn on the page it failed on: its title and breadcrumbs stay, so the user
 * still knows which page broke and how to leave it.
 */
export function ProfilePageBoundary({
  title,
  message,
  resetKey,
  children,
}: {
  title: string;
  message: string;
  resetKey: string;
  children: ReactNode;
}) {
  const isMissing = useIsRecordMissing();
  return (
    <ContentErrorBoundary
      resetKey={resetKey}
      message={message}
      fallback={(retry, { error }) =>
        isMissing(error, MDM_PROFILE_RECORD) ? (
          <PageLoadFailure title={title}>
            <NotFoundError message={MDM_PROFILE_RECORD.missing} />
          </PageLoadFailure>
        ) : (
          <PageLayout title={title} breadcrumbs={[]}>
            <SectionLoadError message={isUnavailable(error) ? PROFILE_UNAVAILABLE : message} onRetry={retry} />
          </PageLayout>
        )
      }
    >
      {children}
    </ContentErrorBoundary>
  );
}
