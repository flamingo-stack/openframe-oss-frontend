'use client';

import { useBillingAccessGate } from '@/app/hooks/use-billing-access-gate';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { isBillingHidden, isBillingReadOnly } from '@/lib/billing-visibility';

/**
 * Whether the app-wide billing bars (`billing-bars.tsx`) are for this person and this build. The shell adds its own
 * terms: a ready session and an unlocked workspace.
 *
 * Every bar exists for its action — top up the balance, activate the subscription — so they need a build that can do
 * it: the mobile builds hide every payment surface (App Store Guideline 3.1.1) and the desktop build shows billing
 * read-only — see `billing-visibility.ts`. Neither page these bars would send you to has a top-up or a checkout on
 * them.
 *
 * And only for someone who may see billing (`useBillingAccessGate`): to anyone else the backend strips the money and
 * refuses the notices, and the bars are not theirs. Nor are they for someone who may only read billing: without
 * Billing Manage the action, and the dismissal, are refused. Billing & Usage keeps what they may read (the balance,
 * the trial's end, an unpaid invoice), though not that a card was declined.
 */
export function useBillingBarsVisible(): boolean {
  const billingsEnabled = useFeatureFlag('billings');
  const billingAccess = useBillingAccessGate();
  const manageBilling = usePermissionRequirement('BILLING_MANAGE');
  return (
    billingsEnabled && billingAccess === 'allowed' && manageBilling.met && !isBillingHidden() && !isBillingReadOnly()
  );
}
