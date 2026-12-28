'use client';

import { LockIcon, LockOpenIcon, PenEditIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { OrgUserSource, OrgUserStatus } from '@/generated/schema-enums';
import { routes } from '@/lib/routes';
import { linkedSystemName } from '../../utils/profile-presentation';
import { useSuspendUser } from '../user-detail/use-suspend-user';
import {
  type ActionAccount,
  editRefusal,
  suspendConfirmation,
  suspendRefusal,
} from '../user-detail/user-detail-header';
import { unavailableMenuItem } from './unavailable-menu-item';

/** A directory account as the menu acts on it; `address` tells two accounts of one directory apart. */
export interface MenuAccount extends ActionAccount {
  readonly address: string | null;
}

const ICON_CLASSES = 'h-5 w-5 text-ods-text-secondary';

/**
 * The "…" menu's items for the person's directory accounts (Figma IAM, 3.4): Suspend or Unsuspend in each directory,
 * by the rules of Tenant Management's user page, and Edit in each directory. An action the account does not take is off
 * and says why in its tooltip (3.15). Suspend asks first; Unsuspend gives access back, so it does not.
 *
 * TODO(Edit User, Figma 3.5): Edit in <directory> is not drawn. It opens the account's own form until the person's edit
 * page holds the directory's fields, so that nothing the page could do is lost; it goes with that page.
 */
export function useAccountMenuItems(
  accounts: readonly MenuAccount[],
  name: string,
): { suspend: ActionsMenuItem[]; edit: ActionsMenuItem[]; confirmation: ReactNode } {
  const router = useRouter();
  const { setSuspended, isSaving } = useSuspendUser();
  const [confirming, setConfirming] = useState<MenuAccount | null>(null);
  // Both write the directory account (Manage on Cloud tenants, RBAC).
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');

  const sharesDirectory = (account: MenuAccount) =>
    accounts.some(other => other.id !== account.id && other.source === account.source);
  /** "Microsoft 365 account", with its address where the person has two in that directory. */
  const accountWords = (account: MenuAccount) => {
    const words = `${linkedSystemName(account.source)} account`;
    return sharesDirectory(account) && account.address ? `${words} ${account.address}` : words;
  };

  const change = (account: MenuAccount, suspended: boolean) => {
    if (!account.organizationId) return;
    setSuspended({ accountId: account.id, organizationId: account.organizationId, name }, suspended, () =>
      setConfirming(null),
    );
  };

  // An OpenFrame account has no provider to block it at (contract W2-D12), as on Tenant Management's user page.
  const suspendable = accounts.filter(account => account.source !== OrgUserSource.OPENFRAME);
  const suspend = suspendable.map((account): ActionsMenuItem => {
    const suspended = account.status === OrgUserStatus.SUSPENDED;
    const refusal = suspendRefusal(account);
    const Icon = suspended ? LockOpenIcon : LockIcon;
    const item = {
      id: `suspend:${account.id}`,
      label: `${suspended ? 'Unsuspend' : 'Suspend'} in ${linkedSystemName(account.source)}`,
      icon: <Icon className={ICON_CLASSES} />,
    };
    if (refusal !== null) return unavailableMenuItem(item, refusal);
    return {
      ...item,
      description: `${suspended ? 'Unblocks' : 'Blocks'} the ${accountWords(account)}.`,
      disabled: isSaving,
      onClick: () => (suspended ? change(account, false) : setConfirming(account)),
      requires: manage,
    };
  });

  const edit = accounts.map((account): ActionsMenuItem => {
    const refusal = editRefusal(account);
    const item = {
      id: `edit:${account.id}`,
      label: `Edit in ${linkedSystemName(account.source)}`,
      icon: <PenEditIcon className={ICON_CLASSES} />,
    };
    if (refusal !== null) return unavailableMenuItem(item, refusal);
    return {
      ...item,
      description: `Opens the ${accountWords(account)}.`,
      // A client-side push, not `href`: the save returns with `router.back()` onto the store it has just updated.
      onClick: () => router.push(routes.users.edit(account.id)),
      requires: manage,
    };
  });

  return {
    suspend,
    edit,
    confirmation: (
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={open => {
          if (!open) setConfirming(null);
        }}
        title="Suspend User"
        description={confirming ? suspendConfirmation(confirming.source, name) : ''}
        confirmLabel="Suspend User"
        variant="warning"
        isPending={isSaving}
        onConfirm={() => {
          if (confirming) change(confirming, true);
        }}
      />
    ),
  };
}
