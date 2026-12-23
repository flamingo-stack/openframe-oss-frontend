'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useEffect, useRef } from 'react';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { BILLING_COUNTRY_DESCRIPTION, BILLING_COUNTRY_TITLE, BillingCountrySelect } from './billing-country-select';
import { type PaywallSource, trackPaywall } from './paywall-analytics';
import { PaywallPayButton } from './paywall-pay-button';
import type { PlanCheckout } from './use-plan-checkout';

/**
 * What stands under the summary: the pay button, or the question in its place. `returned` and `sent` are the pay
 * button again, after the question was closed or answered.
 */
export type PaywallView = 'pay' | 'question' | 'returned' | 'sent';

export interface PaywallPayBlockProps {
  form: PlanCheckout;
  source: PaywallSource;
  /** What paying changes that the customer would not expect (`PaywallCopy.checkoutNote`). */
  note?: string;
  view: PaywallView;
  onViewChange: (view: PaywallView) => void;
}

/** The country, the button, what to know before pressing it, and the way to say why not. */
export function PaywallPayBlock({ form, source, note, view, onViewChange }: PaywallPayBlockProps) {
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
      {/* On the window's step, not the page's: below it the frame pins its own button to the window's bottom. */}
      <div className="hidden md:flex">
        <PaywallPayButton form={form} source={source} className="w-full" />
      </div>
      <div className="flex flex-col items-center gap-[var(--spacing-system-xsf)] text-center">
        {notes && <p className="text-ods-text-secondary text-h6">{notes}</p>}
        {view === 'sent' ? (
          <p
            ref={thanks}
            tabIndex={-1}
            className="rounded-md text-ods-text-primary text-h6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ods-focus"
          >
            Thanks, that helps us.
          </p>
        ) : (
          <Button
            ref={questionButton}
            variant="link"
            data-tone="primary"
            size="compact"
            noPaddingX
            className="underline underline-offset-2"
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
