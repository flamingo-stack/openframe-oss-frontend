'use client';

import { LoadingRegion } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useEffect, useRef } from 'react';
import { LoadingLine } from '@/app/components/shared/loading-line';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { formatShortCurrency } from '@/lib/format-currency';
import { AiCreditSection } from './ai-credit-section';
import { BILLING_COUNTRY_DESCRIPTION, BILLING_COUNTRY_TITLE, BillingCountrySelect } from './billing-country-select';
import { PaymentSummary } from './payment-summary';
import { type PaywallSource, trackPaywall } from './paywall-analytics';
import { PaywallQuestion } from './paywall-question';
import { PlanOptions } from './plan-options';
import { SubscriptionSubmitButton } from './subscription-submit-button';
import type { PlanCheckout } from './use-plan-checkout';

/**
 * What stands under the summary: the pay button, or the question in its place. `returned` and `sent` are the pay
 * button again, after the question was closed or answered.
 */
export type PaywallView = 'pay' | 'question' | 'returned' | 'sent';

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

interface PlanCheckoutBodyProps {
  form: PlanCheckout;
  source: PaywallSource;
  /** What paying changes that the customer would not expect (`PaywallCopy.checkoutNote`). */
  note?: string;
  view: PaywallView;
  onViewChange: (view: PaywallView) => void;
}

/**
 * The paywall: the plan and the AI credit, beside what they cost and the button that pays it.
 *
 * The lock screen and the Activate Subscription modal draw exactly this and differ only in the frame around it.
 * The summary keeps its own column down to `content-sm`: the shell's sidebars leave a laptop's page 690 to 800px. On a
 * phone it is one column, long enough to push the button out of sight, so each frame pins a second
 * `PaywallPayButton` to its bottom below `md` (hidden while the question is open: it takes the button's place).
 */
export function PlanCheckoutBody({ form, source, note, view, onViewChange }: PlanCheckoutBodyProps) {
  return (
    // The one announcement for the form's figures; each value that waits inside is busy without a status of its own.
    <LoadingRegion
      label="Loading plans"
      announce={form.loading}
      className="grid grid-cols-1 items-start gap-[var(--spacing-system-l)] content-sm:grid-cols-[minmax(0,1fr)_280px] content-md:grid-cols-[minmax(0,1fr)_320px] content-lg:grid-cols-[minmax(0,1fr)_380px]"
    >
      <div className="flex min-w-0 flex-col gap-[var(--spacing-system-l)]">
        <PlanOptions plan={form.plan} fleetSize={form.fleetSize} loading={form.loading} />
        {form.showAi && <AiCreditSection form={form} />}
        <section aria-labelledby="included-title" className="flex flex-col gap-[var(--spacing-system-xxs)]">
          <h2 id="included-title" className="text-ods-text-primary text-h3">
            Included in every plan
          </h2>
          <p className="text-ods-text-secondary text-h6">
            No charge per technician.{form.showAi && ' Our AI assistants, Mingo and Fae, are included.'}
          </p>
        </section>
      </div>

      <section
        aria-labelledby="payment-title"
        className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-l)] content-sm:sticky content-sm:top-[var(--spacing-system-l)]"
      >
        <h2 id="payment-title" className="text-ods-text-secondary text-h5">
          What you'll pay
        </h2>
        <PaymentSummary form={form} />
        {view === 'question' ? (
          <PaywallQuestion
            onBack={() => onViewChange('returned')}
            onSent={() => {
              trackPaywall('FEEDBACK_SENT', source, form);
              onViewChange('sent');
            }}
          />
        ) : (
          <PayBlock form={form} source={source} note={note} view={view} onViewChange={onViewChange} />
        )}
      </section>
    </LoadingRegion>
  );
}

/** The country, the button, what to know before pressing it, and the way to say why not. */
function PayBlock({ form, source, note, view, onViewChange }: PlanCheckoutBodyProps) {
  const countryStep = useFeatureFlagGate('billing-country-step');
  const questionButton = useRef<HTMLButtonElement>(null);
  const thanks = useRef<HTMLParagraphElement>(null);

  // Back from the question, whose controls are gone: the keyboard goes on from where it was opened.
  useEffect(() => {
    if (view === 'returned') questionButton.current?.focus();
    if (view === 'sent') thanks.current?.focus();
  }, [view]);

  const notes = [note, form.plan.mode === 'PAYG' && 'Cancel anytime.'].filter(Boolean).join(' ');

  return (
    <>
      {countryStep === 'on' && (
        <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
          <label htmlFor="billing-country" className="text-ods-text-primary text-h6">
            {BILLING_COUNTRY_TITLE}
            <span className="sr-only">. {BILLING_COUNTRY_DESCRIPTION}</span>
          </label>
          <BillingCountrySelect
            id="billing-country"
            value={form.billingCountry}
            onChange={form.setBillingCountry}
            disabled={form.loading}
            prompt={form.billingCountryPrompt}
            className="w-full"
          />
        </div>
      )}
      <div className="hidden md:flex">
        <PaywallPayButton form={form} source={source} className="w-full" />
      </div>
      <div className="flex flex-col items-center gap-[var(--spacing-system-xsf)] text-center">
        {notes && <p className="text-ods-text-secondary text-h6">{notes}</p>}
        {view === 'sent' ? (
          <p ref={thanks} tabIndex={-1} className="text-ods-text-primary outline-none text-h6">
            Thanks, that helps us.
          </p>
        ) : (
          <Button
            ref={questionButton}
            variant="link"
            size="compact"
            noPaddingX
            onClick={() => {
              trackPaywall('NOT_READY_OPENED', source, form);
              onViewChange('question');
            }}
          >
            Not ready to pay yet?
          </Button>
        )}
      </div>
    </>
  );
}
