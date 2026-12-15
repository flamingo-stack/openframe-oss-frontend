'use client';

import { SearchableSelect, type SearchableSelectOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useEffect } from 'react';
import { countryOptions, type IsoCountryCode, isIsoCountryCode } from '@/lib/iso-countries';

/** The field's name and why it is asked, as the card shows them and the modal footer reads them out. */
export const BILLING_COUNTRY_TITLE = 'Billing Country';
export const BILLING_COUNTRY_DESCRIPTION = 'Your billing country determines tax and whether a VAT ID is required.';
/** Under the field once the button was pressed without a country: the one thing the button is waiting for. */
export const BILLING_COUNTRY_REQUIRED = 'Select your billing country to continue';

/** What people type for a country besides its name: its code, and the short forms the ISO name does not carry. */
const ALIASES: Partial<Record<IsoCountryCode, string[]>> = { GB: ['UK', 'Britain'], US: ['USA', 'America'] };

let options: SearchableSelectOption[] | null = null;

function selectOptions(): SearchableSelectOption[] {
  options ??= countryOptions().map(({ value, label }) => ({
    value,
    label,
    keywords: [value, ...(ALIASES[value] ?? [])],
  }));
  return options;
}

export interface BillingCountryFieldProps {
  value: IsoCountryCode | null;
  onChange: (country: IsoCountryCode) => void;
  disabled?: boolean;
  /**
   * Presses of the checkout button with no country (`PlanCheckout.billingCountryPrompt`). From the first, an
   * empty field says what it is waiting for; each press also moves the focus here, which scrolls it into view.
   */
  prompt?: number;
}

interface BillingCountrySelectProps extends BillingCountryFieldProps {
  id: string;
  className?: string;
}

/**
 * Every country, searchable by name or code. It opens on the browser's country when there is one (see
 * `usePlanCheckout`), so most buyers only confirm it.
 */
export function BillingCountrySelect({
  id,
  value,
  onChange,
  disabled,
  prompt = 0,
  className,
}: BillingCountrySelectProps) {
  const error = prompt > 0 && value == null ? BILLING_COUNTRY_REQUIRED : undefined;

  useEffect(() => {
    if (prompt > 0) document.getElementById(id)?.focus();
  }, [id, prompt]);

  return (
    <>
      <SearchableSelect
        id={id}
        options={selectOptions()}
        value={value}
        onValueChange={next => {
          if (isIsoCountryCode(next)) onChange(next);
        }}
        placeholder="Select your billing country"
        searchPlaceholder="Search country"
        emptyText="No countries found"
        disabled={disabled}
        error={error}
        align="end"
        contentClassName="min-w-[274px]"
        className={className}
      />
      {/* The select's trigger marks itself invalid for the eye only (no aria-invalid, no description), so the
          reason is also announced here. Always mounted: a live region read only once it already holds text. */}
      <p role="alert" className="sr-only">
        {error}
      </p>
    </>
  );
}
