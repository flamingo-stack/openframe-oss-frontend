'use client';
'use no memo';

import { Autocomplete } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { Controller, type UseFormReturn } from 'react-hook-form';
import type { AutocompleteOption } from '../../hooks/use-ticket-options';
import type { CreateTicketFormData } from '../../types/create-ticket.types';
import type { FieldOptions } from './use-customer-device-options';

interface TicketDeviceFieldProps {
  form: UseFormReturn<CreateTicketFormData>;
  devices: FieldOptions<AutocompleteOption>;
  hasCustomer: boolean;
  disabled: boolean;
  /** A line under the field, in its own cell of the form's grid. */
  children?: ReactNode;
}

/** The ticket form's Device: one of the customer's, so it waits for a customer. */
export function TicketDeviceField({ form, devices, hasCustomer, disabled, children }: TicketDeviceFieldProps) {
  return (
    <Controller
      name="deviceId"
      control={form.control}
      render={({ field, fieldState }) => (
        <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xsf)]">
          <Autocomplete
            label="Device"
            labelVariant="large"
            options={devices.options}
            value={field.value ?? null}
            onChange={val => {
              devices.pin(devices.options.find(o => o.value === val) ?? null);
              field.onChange(val);
            }}
            onInputChange={devices.onSearch}
            placeholder={hasCustomer ? 'Select Device' : 'Select Customer first'}
            loading={devices.isLoading}
            disabled={disabled || !hasCustomer}
            disableClientFilter
            error={fieldState.error?.message}
            invalid={!!fieldState.error}
          />
          {children}
        </div>
      )}
    />
  );
}
