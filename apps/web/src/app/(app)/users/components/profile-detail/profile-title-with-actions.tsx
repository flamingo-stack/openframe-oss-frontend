'use client';

import type { ReactNode } from 'react';
import { type ActionAccount, UserTitle, useAccountActions } from '../user-detail/user-detail-header';

/**
 * A person's title with Suspend and Edit User for the directory account the page is on (CONTRACT.md 0.12 §7), and
 * Suspend's confirmation.
 */
export function ProfileTitleWithActions({
  title,
  subtitle,
  adornment,
  account,
}: {
  title: string;
  subtitle: string | undefined;
  adornment: ReactNode;
  account: ActionAccount;
}) {
  const { actions, selector, confirmation } = useAccountActions(account, title);
  return (
    <>
      <UserTitle
        title={title}
        subtitle={subtitle}
        adornment={adornment}
        actions={actions}
        selector={selector.length > 0 ? selector : undefined}
      />
      {confirmation}
    </>
  );
}
