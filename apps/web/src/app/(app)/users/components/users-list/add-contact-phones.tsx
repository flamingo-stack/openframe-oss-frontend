'use client';
'use no memo';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { Control } from 'react-hook-form';
import type { ContactFormData } from '../user-edit/contact-form';
import { PhoneNumberInput } from '../user-edit/phone-row/phone-number-input';
import { PhoneTypeSelect } from '../user-edit/phone-row/phone-type-select';
import { PhonesError } from '../user-edit/phone-row/phones-error';
import { RemovePhoneButton } from '../user-edit/phone-row/remove-phone-button';
import { usePhoneRows } from '../user-edit/phone-row/use-phone-rows';
import { NEW_PHONE_ROW } from './add-contact-form';

/**
 * Add Contact's phones (Figma "IAM" 1.2): the number, then its type, labelled over the first row. There is always a
 * row, so one can be removed once there are two. On a phone the number takes the line and the type goes under it.
 */
export function AddContactPhones({ control, disabled }: { control: Control<ContactFormData>; disabled: boolean }) {
  const { fields, append, remove, full, listError } = usePhoneRows(control);

  return (
    <div role="group" aria-label="Phones" className="flex flex-col gap-[var(--spacing-system-xsf)]">
      <div className="flex flex-col gap-[var(--spacing-system-lf)] md:gap-[var(--spacing-system-xsf)]">
        {fields.map((row, index) => (
          <div
            key={row.id}
            className="flex flex-wrap items-end gap-x-[var(--spacing-system-sf)] gap-y-[var(--spacing-system-xsf)]"
          >
            <div className="min-w-0 basis-full md:flex-1 md:basis-0">
              <PhoneNumberInput
                control={control}
                index={index}
                disabled={disabled}
                label={index === 0 ? 'Phone (optional)' : undefined}
                placeholder="Phone number"
              />
            </div>
            <div className="min-w-0 flex-1 md:w-40 md:flex-none">
              <PhoneTypeSelect
                control={control}
                index={index}
                disabled={disabled}
                label={index === 0 ? 'Type' : undefined}
              />
            </div>
            {fields.length > 1 && <RemovePhoneButton index={index} disabled={disabled} onClick={() => remove(index)} />}
          </div>
        ))}
      </div>
      <PhonesError message={listError} />
      <Button
        type="button"
        variant="outline"
        leftIcon={<PlusCircleIcon className="text-ods-text-secondary" />}
        className="self-start"
        onClick={() => append(NEW_PHONE_ROW)}
        disabled={disabled || full}
      >
        Add Phone
      </Button>
    </div>
  );
}
