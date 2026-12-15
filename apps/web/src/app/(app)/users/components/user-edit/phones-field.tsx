'use client';
'use no memo';

import { PlusCircleIcon, TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tag,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type Control, Controller, useFieldArray, useFormState } from 'react-hook-form';
import { isAddedByHand, phoneTypeLabel } from '../../utils/profile-presentation';
import {
  CONTACT_LIMITS,
  type ContactFormData,
  EMPTY_PHONE_ROW,
  FROM_DIRECTORY_HINT,
  isDirectoryPhone,
  phoneTypeChoices,
} from './contact-form';

const PHONES_LABEL_ID = 'contact-phones-label';

interface PhonesFieldProps {
  control: Control<ContactFormData>;
  /** A write is in flight, or the record has not seeded the form yet. */
  disabled: boolean;
  /** Edit Profile: the "Added by hand" mark on the phones a technician added (CONTRACT.md O8). */
  markAddedByHand?: boolean;
}

/**
 * The person's phones: a type and a number per row, a row removed by its trash button, "Add Phone" up to the limit.
 * A phone the directory synced is read-only and has no trash button: it is sent back unchanged, and the next sync
 * would restore it anyway (CONTRACT.md 0.12 §1).
 */
export function PhonesField({ control, disabled, markAddedByHand = false }: PhonesFieldProps) {
  const { fields, append, remove } = useFieldArray({ control, name: 'phones' });
  // The list's own refusal (too many phones), raised by the schema or by the server.
  const { errors } = useFormState({ control, name: 'phones' });
  const listError = errors.phones?.root?.message ?? errors.phones?.message;
  const full = fields.length >= CONTACT_LIMITS.phones;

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
            return (
              <div key={row.id} className="flex items-start gap-[var(--spacing-system-xsf)]">
                <div className="w-[140px] shrink-0">
                  <Controller
                    name={`phones.${index}.type`}
                    control={control}
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange} disabled={disabled || fromDirectory}>
                        <SelectTrigger aria-label={`Phone ${index + 1} type`}>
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
                </div>
                <div className="min-w-0 flex-1">
                  <Controller
                    name={`phones.${index}.number`}
                    control={control}
                    render={({ field, fieldState: { error } }) => (
                      <Input
                        type="tel"
                        aria-label={`Phone ${index + 1}`}
                        placeholder="+1-555-0123"
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        disabled={disabled || fromDirectory}
                        maxLength={CONTACT_LIMITS.phone}
                        invalid={!!error}
                        error={error?.message ?? (fromDirectory ? FROM_DIRECTORY_HINT : undefined)}
                        errorVariant={error ? 'error' : 'muted'}
                      />
                    )}
                  />
                </div>
                {markAddedByHand && row.source !== null && isAddedByHand(row.source) && (
                  <Tag label="Added by hand" variant="grey" className="mt-[10px] shrink-0" />
                )}
                {!fromDirectory && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`Remove phone ${index + 1}`}
                    leftIcon={<TrashIcon />}
                    className="shrink-0 [&_svg]:!text-ods-error"
                    onClick={() => remove(index)}
                    disabled={disabled}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
      {listError && (
        <p role="alert" className="text-ods-error text-h6">
          {listError}
        </p>
      )}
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
