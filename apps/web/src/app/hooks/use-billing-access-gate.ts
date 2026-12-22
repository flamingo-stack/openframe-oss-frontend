'use client';

import { useAdminGate } from '@/app/hooks/use-admin-gate';
import { usePermissionGate, useRolesGate } from '@/app/hooks/use-permission-gate';

/**
 * Three states, for the same reason feature flags have three: "we don't know yet" is
 * not "no". A surface that 404s or hides on a guessed `denied` would close itself for
 * the people it belongs to, and `notFound()` throws — nothing re-renders it once the
 * real answer lands.
 */
export type BillingAccessGate = 'loading' | 'allowed' | 'denied';

/**
 * May the signed-in user see this workspace's billing (the Billing & Usage card and page, the money, the billing bars
 * and notices)?
 *
 * With roles on (`useRolesGate`): Billing View, from `/me` `permissions`. Without it the backend strips the money and
 * refuses the other billing queries (`FORBIDDEN`), so none of them is asked.
 *
 * With roles off, today's rule: owners and admins (`use-admin-gate.ts`). Admins are in because they run the workspace
 * day to day — the ones who add the devices the plan is sized for, and the ones who hit the limits. Everyone else is
 * out: to a member, billing is neither useful nor theirs.
 *
 * Narrower, owner-only questions (account deletion hands the workspace over) stay on `use-owner-gate.ts` — this one is
 * about billing, not about ownership.
 */
export function useBillingAccessGate(): BillingAccessGate {
  const roles = useRolesGate();
  const billingView = usePermissionGate('BILLING_VIEW');
  const admin = useAdminGate();
  if (roles === 'loading') return 'loading';
  if (roles === 'on') return billingView;
  if (admin === 'loading') return 'loading';
  return admin === 'admin' ? 'allowed' : 'denied';
}
