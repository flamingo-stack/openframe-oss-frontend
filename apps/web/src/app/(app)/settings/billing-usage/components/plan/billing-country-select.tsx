'use client';

import { SearchableSelect, type SearchableSelectOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { countryOptions, type IsoCountryCode, isIsoCountryCode } from '@/lib/iso-countries';

const TITLE = 'Billing Country';
const DESCRIPTION = 'Your billing country determines tax and whether a VAT ID is required.';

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

interface BillingCountrySelectProps {
  id: string;
  value: IsoCountryCode | null;
  onChange: (country: IsoCountryCode) => void;
  disabled?: boolean;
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

interface BillingCountryCardProps {
  value: IsoCountryCode | null;
  onChange: (country: IsoCountryCode) => void;
  disabled?: boolean;
  /** The checkout button, beside the field. Hidden below `md`, where the page pins it to the bottom of the window. */
  action: ReactNode;
}

/**
 * The paywall's last step before Stripe: the buyer's country, which decides
 * whether the payment page requires a tax ID (UK, EU, Norway) and starts the
 * address there. The buyer can still change the address on that page.
 */
export function BillingCountryCard({ value, onChange, disabled, action }: BillingCountryCardProps) {
  const id = 'billing-country';
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-bg p-[var(--spacing-system-l)] content-md:flex-row content-md:items-center"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <label id={`${id}-title`} htmlFor={id} className="text-ods-text-primary text-h3">
          {TITLE}
        </label>
        <p className="text-ods-text-secondary text-h6">{DESCRIPTION}</p>
      </div>
      <BillingCountrySelect
        id={id}
        value={value}
        onChange={onChange}
        disabled={disabled}
        className="w-full content-md:w-auto content-md:min-w-[274px]"
      />
      <div className="hidden shrink-0 md:flex">{action}</div>
    </section>
  );
}

/** The same field in a modal's footer, where the heading would not fit: its name is read, not shown. */
export function BillingCountryFooterField({ value, onChange, disabled }: Omit<BillingCountryCardProps, 'action'>) {
  const id = 'billing-country-footer';
  return (
    <div className="flex shrink-0 flex-col">
      <label htmlFor={id} className="sr-only">
        {TITLE}. {DESCRIPTION}
      </label>
      <BillingCountrySelect
        id={id}
        value={value}
        onChange={onChange}
        disabled={disabled}
        className="w-full sm:w-auto sm:min-w-[274px]"
      />
    </div>
  );
}
