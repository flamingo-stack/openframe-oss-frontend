'use client';

import { useEffect } from 'react';
import {
  capturePaywallEvent,
  capturePaywallOpened,
  PAYWALL_EVENTS,
  type PaywallEventProperties,
} from '@/lib/posthog/posthog-events';
import type { PlanCheckout } from './use-plan-checkout';

/** Which paywall this is, on every event it reports. */
export type PaywallSource = Pick<PaywallEventProperties, 'surface' | 'subscription_status'>;

/** Reports the paywall opened, once it has its plans: a refused or still loading one is not a paywall seen. */
export function usePaywallOpened({ surface, subscription_status }: PaywallSource, ready: boolean): void {
  useEffect(() => {
    if (!ready) return undefined;
    return capturePaywallOpened({ surface, subscription_status });
  }, [ready, surface, subscription_status]);
}

/** Reports what the customer did, with the plan and the amount that were on screen. */
export function trackPaywall(
  event: Exclude<keyof typeof PAYWALL_EVENTS, 'OPENED'>,
  source: PaywallSource,
  form: PlanCheckout,
): void {
  capturePaywallEvent(PAYWALL_EVENTS[event], {
    ...source,
    plan: form.plan.mode === 'ANNUAL' ? 'annual' : 'monthly',
    amount_usd: form.summary ? Math.round(form.summary.todayUsd * 100) / 100 : undefined,
  });
}
