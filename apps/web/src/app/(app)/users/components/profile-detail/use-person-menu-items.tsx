'use client';

import { Copy02Icon, Link01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import { LINK_ACCOUNTS_LABEL } from './linked-accounts-rows';

const ICON_CLASSES = 'h-5 w-5 text-ods-text-secondary';

/**
 * The first items of the title's "…" menu (Figma IAM, 3.4 and 7.3), the same for a user and a contact: Link Accounts,
 * as over the Linked Accounts table (never for a person marked not a person, who is never joined), and Copy Email
 * Address, for a person who has one.
 */
export function usePersonMenuItems(person: {
  id: string;
  email: string | null | undefined;
  notAPerson: boolean;
}): ActionsMenuItem[] {
  const router = useRouter();
  const { copy } = useCopyToClipboard({ successDescription: 'Email address copied to clipboard' });
  // Link writes the person (Manage on Cloud tenants, RBAC); a copy writes nothing.
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  const { id, email, notAPerson } = person;

  const link: ActionsMenuItem = {
    id: 'link-accounts',
    label: LINK_ACCOUNTS_LABEL,
    icon: <Link01Icon className={ICON_CLASSES} />,
    onClick: () => router.push(routes.users.link(id)),
    requires: manage,
  };
  const copyEmail: ActionsMenuItem = {
    id: 'copy-email',
    label: 'Copy Email Address',
    icon: <Copy02Icon className={ICON_CLASSES} />,
    onClick: () => void copy(email ?? ''),
  };
  return [...(notAPerson ? [] : [link]), ...(email ? [copyEmail] : [])];
}
