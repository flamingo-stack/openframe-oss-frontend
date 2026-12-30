'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { loadErrorProps } from '@/lib/query-state';

/** Read with the person: the whole page, the Overview, Accounts and Devices. */
export const USER_LOAD_ERROR = "Couldn't load this user.";

/**
 * What stands in the place of something that could not be read (Figma IAM, 11.3 and 11.6): its title ("Couldn't load
 * groups.") and Try Again, or, with no connection, the app's offline words alone. Drawn as the Users list draws it.
 */
export function LoadFailed({
  title,
  retry,
  isOffline = false,
}: {
  title: string;
  retry: () => void;
  isOffline?: boolean;
}) {
  const { message, onRetry } = loadErrorProps(isOffline, title, retry);
  return (
    <AttentionAlert
      variant="neutral"
      title={message}
      description={onRetry && 'Try again in a moment.'}
      action={
        onRetry && (
          <Button variant="outline" onClick={onRetry}>
            Try Again
          </Button>
        )
      }
    />
  );
}

/** `ContentErrorBoundary`'s `fallback` for a tab: the same block, where the tab's content starts. */
export function tabLoadFailed(title: string) {
  return function TabLoadFailed(retry: () => void, { isOffline }: { isOffline: boolean }): ReactNode {
    return (
      <div className="pt-[var(--spacing-system-m)]">
        <LoadFailed title={title} retry={retry} isOffline={isOffline} />
      </div>
    );
  };
}
