'use no memo';
'use client';

import { CheckboxBlock, Input } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type Control, Controller, useWatch } from 'react-hook-form';
import { OsPolicyDaysField } from './os-policy-days-field';
import { WINDOW_TIME_OPTIONS } from './os-policy-options';
import type { OsPolicyFormValues } from './os-policy-schema';
import { OsPolicySection } from './os-policy-section';
import { OsPolicySelect } from './os-policy-select';

// Exploited updates follow the window and the wait like any other (product, 2026-12-21): urgent ones go through
// Flamingo Advisory, so the hint promises nothing more.
const HINT = `0 is right away. For an urgent update, use "Update All".`;

/** A number field's value: the number typed, NaN while it is empty (the schema says what is wrong). */
const toNumber = (text: string) => (text === '' ? Number.NaN : Number(text));

interface OsPolicyWindowFieldsProps {
  control: Control<OsPolicyFormValues>;
  disabled: boolean;
}

/** When to Install (design P2): the install window, if any, and how long an update waits after its release. */
export function OsPolicyWindowFields({ control, disabled }: OsPolicyWindowFieldsProps) {
  const windowEnabled = useWatch({ control, name: 'windowEnabled' });
  return (
    <OsPolicySection title="When to Install" hint={HINT}>
      <Controller
        name="windowEnabled"
        control={control}
        render={({ field }) => (
          <CheckboxBlock
            checked={field.value}
            onCheckedChange={field.onChange}
            disabled={disabled}
            label="Install only in a window"
            description="Days and hours in the device's local time. Outside them nothing installs or restarts; a device that was off or offline installs in its next window."
          />
        )}
      />
      {windowEnabled && (
        <>
          <OsPolicyDaysField control={control} disabled={disabled} />
          {/* The design system draws a select's error under the field, over what follows: the extra 8px keeps
              "must end at another hour" clear of Days after release (20px at least, with the section's gap). */}
          <div className="mb-[var(--spacing-system-xsf)] grid grid-cols-1 gap-[var(--spacing-system-m)] content-md:grid-cols-2">
            <OsPolicySelect
              control={control}
              name="fromTime"
              label="From"
              options={WINDOW_TIME_OPTIONS}
              storedLabel={time => time}
              disabled={disabled}
            />
            <OsPolicySelect
              control={control}
              name="toTime"
              label="To"
              options={WINDOW_TIME_OPTIONS}
              storedLabel={time => time}
              disabled={disabled}
            />
          </div>
        </>
      )}
      <Controller
        name="daysAfterRelease"
        control={control}
        render={({ field, fieldState }) => (
          <Input
            type="number"
            min={0}
            max={365}
            label="Days after release"
            labelVariant="large"
            className="content-md:max-w-[260px]"
            value={Number.isNaN(field.value) ? '' : field.value}
            onChange={event => field.onChange(toNumber(event.target.value))}
            onBlur={field.onBlur}
            endAdornment={<span className="text-ods-text-secondary text-h6">days</span>}
            error={fieldState.error?.message}
            disabled={disabled}
          />
        )}
      />
    </OsPolicySection>
  );
}
