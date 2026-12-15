'use client';

import type { ReactNode } from 'react';
import {
  BILLING_COUNTRY_DESCRIPTION,
  BILLING_COUNTRY_TITLE,
  type BillingCountryFieldProps,
  BillingCountrySelect,
} from './billing-country-select';

interface BillingCountryCardProps extends BillingCountryFieldProps {
  /** The checkout button, beside the field. Hidden below `md`, where the page pins it to the bottom of the window. */
  action: ReactNode;
}

/**
 * The paywall's last step before Stripe: the buyer's country, which decides
 * whether the payment page requires a tax ID (UK, EU, Norway) and starts the
 * address there. The buyer can still change the address on that page.
 */
export function BillingCountryCard({ value, onChange, disabled, prompt, action }: BillingCountryCardProps) {
  const id = 'billing-country';
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-bg p-[var(--spacing-system-l)] content-md:flex-row content-md:items-center"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <label id={`${id}-title`} htmlFor={id} className="text-ods-text-primary text-h3">
          {BILLING_COUNTRY_TITLE}
        </label>
        <p className="text-ods-text-secondary text-h6">{BILLING_COUNTRY_DESCRIPTION}</p>
      </div>
      {/* The select wraps its trigger in a full-width field (the slot its error message hangs from), and a
          className reaches only the trigger: sized here, that wrapper would take the whole row from the text. */}
      <div className="w-full content-md:w-auto content-md:min-w-[274px] content-md:shrink-0">
        <BillingCountrySelect
          id={id}
          value={value}
          onChange={onChange}
          disabled={disabled}
          prompt={prompt}
          className="w-full"
        />
      </div>
      <div className="hidden shrink-0 md:flex">{action}</div>
    </section>
  );
}
