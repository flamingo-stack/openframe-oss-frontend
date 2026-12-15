'use client';

import {
  BILLING_COUNTRY_DESCRIPTION,
  BILLING_COUNTRY_TITLE,
  type BillingCountryFieldProps,
  BillingCountrySelect,
} from './billing-country-select';

/** The country field in a modal's footer, where the card's heading would not fit: its name is read, not shown. */
export function BillingCountryFooterField({ value, onChange, disabled, prompt }: BillingCountryFieldProps) {
  const id = 'billing-country-footer';
  return (
    <div className="flex shrink-0 flex-col">
      <label htmlFor={id} className="sr-only">
        {BILLING_COUNTRY_TITLE}. {BILLING_COUNTRY_DESCRIPTION}
      </label>
      <BillingCountrySelect
        id={id}
        value={value}
        onChange={onChange}
        disabled={disabled}
        prompt={prompt}
        className="w-full sm:w-auto sm:min-w-[274px]"
      />
    </div>
  );
}
