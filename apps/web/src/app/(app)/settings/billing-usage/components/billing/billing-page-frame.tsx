'use client';

import { ExternalLinkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionsMenuGroup,
  type PageActionButton,
  PageLayout,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { PENDING_PAGE_MENU } from '@/app/components/shared/row-menu-pending';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { openBillingInBrowser } from '@/lib/billing-visibility';
import { routes } from '@/lib/routes';

/**
 * The read-only (desktop) build's one header action: billing is changed in the browser. Stated before the
 * subscription answers, so the page's header holds it loading and loaded alike.
 */
export const READ_ONLY_BILLING_ACTIONS: PageActionButton[] = [
  {
    label: 'Manage Billing',
    icon: <ExternalLinkIcon className="h-6 w-6" />,
    onClick: openBillingInBrowser,
    variant: 'accent',
  },
];

/** The paid plan's header action, here so that its inert stand-in below always carries the same words. */
export const MANAGE_AI_BALANCE_LABEL = 'Manage AI Balance';

/** A paid plan's header, the typical one, drawn inert until the subscription says which actions it has. */
const PENDING_BILLING_ACTION: PageActionButton = { label: MANAGE_AI_BALANCE_LABEL, variant: 'outline' };

/** The page's own layout class, for its failed state too, which `PageLoadFailure` draws. */
export const BILLING_PAGE_CLASS = 'px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

/** The page's title, for its failed state too. */
export const BILLING_PAGE_TITLE = 'Billing & Usage';

interface BillingPageFrameProps {
  actions?: PageActionButton[];
  menuActions?: ActionsMenuGroup[];
  /** The header's actions are the subscription's and it has not answered: the typical ones are drawn, inert. */
  loadingActions?: boolean;
  children: ReactNode;
}

/**
 * The billing page's frame: its title, its back link and its header actions. Static, so the page
 * (`BillingUsageScreen`) and the wait for its code (`billing-usage-view.tsx`'s dynamic fallback) draw one frame, never two copies.
 */
export function BillingPageFrame({ actions, menuActions, loadingActions = false, children }: BillingPageFrameProps) {
  const handleBack = useSafeBack(routes.settings.root());
  // Known before the subscription is, as a rule: without Billing Manage the stand-in is drawn disabled too.
  const requires = usePermissionRequirement('BILLING_MANAGE');
  return (
    <PageLayout
      title={BILLING_PAGE_TITLE}
      className={BILLING_PAGE_CLASS}
      backButton={{ label: 'Back to Settings', onClick: handleBack }}
      actionsVariant="menu-primary"
      actions={loadingActions ? [{ ...PENDING_BILLING_ACTION, requires }] : actions}
      menuActions={loadingActions ? PENDING_PAGE_MENU : menuActions}
      loadingActions={loadingActions}
    >
      {children}
    </PageLayout>
  );
}
