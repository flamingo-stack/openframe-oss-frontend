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

interface PhoneControlProps {
  control: Control<ContactFormData>;
  /** The row's place in the form's `phones`. */
  index: number;
  disabled: boolean;
  /** A visible label over the control; absent, the row is named to a screen reader alone. */
  label?: string;
}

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

/** One phone's number; `hint` is what a read-only one says under it. */
export function PhoneNumberInput({
  control,
  index,
  disabled,
  label,
  placeholder,
  hint,
}: PhoneControlProps & { placeholder: string; hint?: string }) {
  return (
    <Controller
      name={`phones.${index}.number`}
      control={control}
      render={({ field, fieldState: { error } }) => (
        <Input
          type="tel"
          label={label}
          labelVariant="large"
          aria-label={label ?? `Phone ${index + 1}`}
          placeholder={placeholder}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          disabled={disabled}
          maxLength={CONTACT_LIMITS.phone}
          invalid={!!error}
          error={error?.message ?? hint}
          errorVariant={error ? 'error' : 'muted'}
        />
      )}
    />
  );
}

export function RemovePhoneButton({
  index,
  disabled,
  onClick,
}: {
  index: number;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={`Remove phone ${index + 1}`}
      leftIcon={<TrashIcon />}
      className="shrink-0 [&_svg]:!text-ods-error"
      onClick={onClick}
      disabled={disabled}
    />
  );
}

/** The form's phone rows, whether one more fits, and the list's own refusal (too many phones). */
export function usePhoneRows(control: Control<ContactFormData>) {
  const { fields, append, remove } = useFieldArray({ control, name: 'phones' });
  const { errors } = useFormState({ control, name: 'phones' });
  return {
    fields,
    append,
    remove,
    full: fields.length >= CONTACT_LIMITS.phones,
    // Raised by the schema or by the server.
    listError: errors.phones?.root?.message ?? errors.phones?.message,
  };
}

export function PhonesError({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-ods-error text-h6">
      {message}
    </p>
  );
}

interface PhonesFieldProps {
  control: Control<ContactFormData>;
  /** A write is in flight, or the record has not seeded the form yet. */
  disabled: boolean;
  /** The "Added by hand" mark on the phones a technician added (CONTRACT.md O8). */
  markAddedByHand?: boolean;
}

/**
 * The person's phones on Edit Profile: a type and a number per row, a row removed by its trash button, "Add Phone" up to
 * the limit. A phone the directory synced is read-only and has no trash button: it is sent back unchanged, and the next
 * sync would restore it anyway (CONTRACT.md 0.12 §1). Add Contact draws its own rows (`AddContactPhones`).
 */
export function PhonesField({ control, disabled, markAddedByHand = false }: PhonesFieldProps) {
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
                    hint={fromDirectory ? FROM_DIRECTORY_HINT : undefined}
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
