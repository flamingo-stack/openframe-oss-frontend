'use no memo';
'use client';

import { Checkbox } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type Control, Controller } from 'react-hook-form';
import type { DayOfWeek } from '@/generated/schema-enums';
import { WEEK_DAYS } from '../shared/os-update-presentation';
import type { OsPolicyFormValues } from './os-policy-schema';

/** The picked days with one turned on or off, kept in week order. */
function toggleDay(days: readonly DayOfWeek[], day: DayOfWeek, on: boolean): DayOfWeek[] {
  return WEEK_DAYS.map(item => item.value).filter(value => (value === day ? on : days.includes(value)));
}

/** The install window's days (design P2): a checkbox per day of the week, its error under them. */
export function OsPolicyDaysField({ control, disabled }: { control: Control<OsPolicyFormValues>; disabled: boolean }) {
  return (
    <Controller
      name="days"
      control={control}
      render={({ field, fieldState }) => (
        <div className="flex flex-col gap-[var(--spacing-system-xs)]">
          <div className="flex flex-wrap gap-[var(--spacing-system-m)]" role="group" aria-label="Days">
            {WEEK_DAYS.map(day => (
              <label
                key={day.value}
                className="flex items-center gap-[var(--spacing-system-xs)] text-ods-text-primary text-h6"
              >
                <Checkbox
                  aria-label={day.short}
                  checked={field.value.includes(day.value)}
                  disabled={disabled}
                  onCheckedChange={checked => field.onChange(toggleDay(field.value, day.value, checked === true))}
                />
                {day.short}
              </label>
            ))}
          </div>
          {fieldState.error?.message && <p className="text-ods-error text-h6">{fieldState.error.message}</p>}
        </div>
      )}
    />
  );
}
