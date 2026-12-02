'use client';

import { SearchableSelect, type SearchableSelectOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { countryOptions, type IsoCountryCode, isIsoCountryCode } from '@/lib/iso-countries';

/** The field's name and why it is asked, as the card shows them and the modal footer reads them out. */
export const BILLING_COUNTRY_TITLE = 'Billing Country';
export const BILLING_COUNTRY_DESCRIPTION = 'Your billing country determines tax and whether a VAT ID is required.';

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
}

interface BillingCountrySelectProps extends BillingCountryFieldProps {
  id: string;
  className?: string;
}

/** Every country, searchable by name or code. Nothing is chosen up front: the buyer names it. */
export function BillingCountrySelect({ id, value, onChange, disabled, className }: BillingCountrySelectProps) {
  return (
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
      align="end"
      contentClassName="min-w-[274px]"
      className={className}
    />
  );
}
