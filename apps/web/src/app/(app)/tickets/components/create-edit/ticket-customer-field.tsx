'use client';
'use no memo';

import { Autocomplete } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { Controller, type UseFormReturn } from 'react-hook-form';
import type { AvatarOption } from '../../hooks/use-ticket-options';
import type { CreateTicketFormData } from '../../types/create-ticket.types';
import { avatarStartAdornment, renderAvatarOption } from '../avatar-autocomplete';
import type { FieldOptions } from './use-customer-device-options';

const renderOrganizationOption = renderAvatarOption('square');

interface TicketCustomerFieldProps {
  form: UseFormReturn<CreateTicketFormData>;
  customers: FieldOptions<AvatarOption>;
  disabled: boolean;
  onCustomerChange: (organizationId: string | null) => void;
}

/** The ticket form's Customer. Another customer clears the device: it is one of the customer's. */
export function TicketCustomerField({ form, customers, disabled, onCustomerChange }: TicketCustomerFieldProps) {
  return (
    <Controller
      name="organizationId"
      control={form.control}
      render={({ field, fieldState }) => (
        <Autocomplete
          label="Customer"
          labelVariant="large"
          options={customers.options}
          value={field.value ?? null}
          onChange={val => {
            customers.pin(customers.options.find(o => o.value === val) ?? null);
            field.onChange(val);
            // Clear, not `resetField`: once the form is seeded from a
            // ticket, the field's default IS that ticket's device.
            form.setValue('deviceId', null);
            onCustomerChange(val);
          }}
          onInputChange={customers.onSearch}
          placeholder="Select Customer"
          loading={customers.isLoading}
          disabled={disabled}
          disableClientFilter
          error={fieldState.error?.message}
          invalid={!!fieldState.error}
          startAdornment={avatarStartAdornment(
            customers.options.find(o => o.value === field.value),
            'square',
          )}
          renderOption={renderOrganizationOption}
        />
      )}
    />
  );
}
