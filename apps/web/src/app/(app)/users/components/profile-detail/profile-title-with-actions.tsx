'use client';

import type { ActionsMenuGroup, PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { type ActionAccount, UserTitle, useAccountActions } from '../user-detail/user-detail-header';

/**
 * A person's title with the person's own actions (`profileActions`, `menuActions` and their `confirmation`), then
 * Suspend and Edit User for the directory account the page is on (CONTRACT.md 0.12 §7), and Suspend's confirmation.
 */
export function ProfileTitleWithActions({
  title,
  subtitle,
  adornment,
  account,
  profileActions,
  menuActions,
  confirmation: profileConfirmation,
}: {
  title: string;
  subtitle: string | undefined;
  adornment: ReactNode;
  account: ActionAccount;
  profileActions: PageActionButton[];
  menuActions: ActionsMenuGroup[];
  confirmation: ReactNode;
}) {
  const { actions, selector, confirmation } = useAccountActions(account, title);
  return (
    <>
      <UserTitle
        title={title}
        subtitle={subtitle}
        adornment={adornment}
        actions={[...profileActions, ...actions]}
        selector={selector.length > 0 ? selector : undefined}
        menuActions={menuActions}
      />
      {profileConfirmation}
      {confirmation}
    </>
  );
}
