'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { LoadingLine } from '@/app/components/shared/loading-line';
import { formatShortCurrency } from '@/lib/format-currency';
import { type PaywallSource, trackPaywall } from './paywall-analytics';
import { SubscriptionSubmitButton } from './subscription-submit-button';
import type { PlanCheckout } from './use-plan-checkout';

interface PaywallPayButtonProps {
  form: PlanCheckout;
  source: PaywallSource;
  className?: string;
}

/** "Pay $X and activate": the amount is the summary's "Today". */
export function PaywallPayButton({ form, source, className }: PaywallPayButtonProps) {
  const loading = useLoadingScope() || form.loading;
  return (
    <SubscriptionSubmitButton
      needsCheckout
      packageUpdates={[]}
      checkoutProducts={form.checkoutProducts}
      hasInvalidCustom={form.hasInvalidQuantity}
      checkout={{
        tokenAmountUsd: form.tokenAmountUsd,
        autoTopUpEnabled: form.autoTopUp,
        validateTopUp: form.credit.topUp.validate,
        billingCountry: form.billingCountry,
        onCountryMissing: form.promptBillingCountry,
        onPress: () => trackPaywall('PAY_CLICKED', source, form),
      }}
      label={
        loading || !form.summary ? (
          <>
            Pay <LoadingLine as="span" type="inherit" className="w-8" regionClassName="inline-block" /> and activate
          </>
        ) : (
          `Pay ${formatShortCurrency(form.summary.todayUsd)} and activate`
        )
      }
      className={className}
    />
  );
}
