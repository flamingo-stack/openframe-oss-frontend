'use client';
'use no memo';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { Controller } from 'react-hook-form';
import { phoneTypeLabel } from '../../../utils/profile-presentation';
import { phoneTypeChoices } from '../contact-form';
import type { PhoneControlProps } from './use-phone-rows';

/** One phone's kind: Mobile, Work, Home. */
export function PhoneTypeSelect({ control, index, disabled, label }: PhoneControlProps) {
  return (
    <Controller
      name={`phones.${index}.type`}
      control={control}
      render={({ field }) => (
        <Select value={field.value} onValueChange={field.onChange} disabled={disabled}>
          <SelectTrigger label={label} labelVariant="large" aria-label={`Phone ${index + 1} type`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {phoneTypeChoices(field.value).map(type => (
              <SelectItem key={type} value={type}>
                {phoneTypeLabel(type)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}
