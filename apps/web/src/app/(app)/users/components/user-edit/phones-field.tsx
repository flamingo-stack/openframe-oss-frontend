'use client';
'use no memo';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Label, Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { Control } from 'react-hook-form';
import { isAddedByHand } from '../../utils/profile-presentation';
import {
  type ContactFormData,
  EMPTY_PHONE_ROW,
  fromDirectoryHint,
  isDirectoryPhone,
  UNNAMED_DIRECTORY,
} from './contact-form';
import { PhoneNumberInput } from './phone-row/phone-number-input';
import { PhoneTypeSelect } from './phone-row/phone-type-select';
import { PhonesError } from './phone-row/phones-error';
import { RemovePhoneButton } from './phone-row/remove-phone-button';
import { usePhoneRows } from './phone-row/use-phone-rows';

const PHONES_LABEL_ID = 'contact-phones-label';

interface PhonesFieldProps {
  control: Control<ContactFormData>;
  /** A write is in flight, or the record has not seeded the form yet. */
  disabled: boolean;
  /** Where the synced phones come from, by name. */
  directory?: string;
  /** The "Added by hand" mark on the phones a technician added (CONTRACT.md O8). */
  markAddedByHand?: boolean;
}

/**
 * The person's phones on Edit Profile: a type and a number per row, a row removed by its trash button, "Add Phone" up to
 * the limit. A phone the directory synced is read-only and has no trash button: it is sent back unchanged, and the next
 * sync would restore it anyway (CONTRACT.md 0.12 §1). Add Contact draws its own rows (`AddContactPhones`).
 */
export function PhonesField({
  control,
  disabled,
  directory = UNNAMED_DIRECTORY,
  markAddedByHand = false,
}: PhonesFieldProps) {
  const { fields, append, remove, full, listError } = usePhoneRows(control);

  return (
    <div role="group" aria-labelledby={PHONES_LABEL_ID} className="flex flex-col gap-[var(--spacing-system-sf)]">
      <Label id={PHONES_LABEL_ID} variant="large">
        Phones
      </Label>
      {fields.length === 0 && <p className="text-ods-text-secondary text-h6">No phone numbers yet.</p>}
      {fields.length > 0 && (
        <div className="flex flex-col gap-[var(--spacing-system-lf)]">
          {fields.map((row, index) => {
            const fromDirectory = isDirectoryPhone(row);
            const locked = disabled || fromDirectory;
            return (
              <div key={row.id} className="flex items-start gap-[var(--spacing-system-xsf)]">
                <div className="w-[140px] shrink-0">
                  <PhoneTypeSelect control={control} index={index} disabled={locked} />
                </div>
                <div className="min-w-0 flex-1">
                  <PhoneNumberInput
                    control={control}
                    index={index}
                    disabled={locked}
                    placeholder="+1-555-0123"
                    hint={fromDirectory ? fromDirectoryHint(directory) : undefined}
                  />
                </div>
                {markAddedByHand && row.source !== null && isAddedByHand(row.source) && (
                  <Tag label="Added by hand" variant="grey" className="mt-[10px] shrink-0" />
                )}
                {!fromDirectory && (
                  <RemovePhoneButton index={index} disabled={disabled} onClick={() => remove(index)} />
                )}
              </div>
            );
          })}
        </div>
      )}
      <PhonesError message={listError} />
      <Button
        type="button"
        variant="outline"
        size="small"
        leftIcon={<PlusCircleIcon className="text-ods-text-secondary" />}
        className="self-start"
        onClick={() => append(EMPTY_PHONE_ROW)}
        disabled={disabled || full}
      >
        Add Phone
      </Button>
    </div>
  );
}
