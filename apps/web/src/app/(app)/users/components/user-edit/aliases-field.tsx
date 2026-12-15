'use client';
'use no memo';

import { PlusCircleIcon, TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Input, Label } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type Control, Controller, useFieldArray, useFormState } from 'react-hook-form';
import { CONTACT_LIMITS, type ContactFormData, EMPTY_ALIAS_ROW } from './contact-form';

const ALIASES_LABEL_ID = 'profile-aliases-label';

interface AliasesFieldProps {
  control: Control<ContactFormData>;
  /** A write is in flight, or the record has not seeded the form yet. */
  disabled: boolean;
}

/**
 * "Also receives email at" (CONTRACT.md 0.12 §1, `aliases`): the other addresses of the person, one per row. They are
 * OpenFrame's for everyone and only describe the person: an account is never linked by them (D16).
 */
export function AliasesField({ control, disabled }: AliasesFieldProps) {
  const { fields, append, remove } = useFieldArray({ control, name: 'aliases' });
  const { errors } = useFormState({ control, name: 'aliases' });
  const listError = errors.aliases?.root?.message ?? errors.aliases?.message;
  const full = fields.length >= CONTACT_LIMITS.aliases;

  return (
    <div role="group" aria-labelledby={ALIASES_LABEL_ID} className="flex flex-col gap-[var(--spacing-system-sf)]">
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <Label id={ALIASES_LABEL_ID} variant="large">
          Also receives email at
        </Label>
        <p className="text-ods-text-secondary text-h6">
          Other addresses this person is known by. They never link accounts on their own.
        </p>
      </div>
      {fields.length > 0 && (
        <div className="flex flex-col gap-[var(--spacing-system-lf)]">
          {fields.map((row, index) => (
            <div key={row.id} className="flex items-start gap-[var(--spacing-system-xsf)]">
              <div className="min-w-0 flex-1">
                <Controller
                  name={`aliases.${index}.value`}
                  control={control}
                  render={({ field, fieldState: { error } }) => (
                    <Input
                      type="email"
                      aria-label={`Other address ${index + 1}`}
                      placeholder="name@company.com"
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      disabled={disabled}
                      maxLength={CONTACT_LIMITS.email}
                      invalid={!!error}
                      error={error?.message}
                    />
                  )}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Remove other address ${index + 1}`}
                leftIcon={<TrashIcon />}
                className="shrink-0 [&_svg]:!text-ods-error"
                onClick={() => remove(index)}
                disabled={disabled}
              />
            </div>
          ))}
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
        onClick={() => append(EMPTY_ALIAS_ROW)}
        disabled={disabled || full}
      >
        Add Address
      </Button>
    </div>
  );
}
