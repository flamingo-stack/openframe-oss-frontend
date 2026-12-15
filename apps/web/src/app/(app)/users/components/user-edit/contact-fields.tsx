'use client';
'use no memo';

import { Input, Textarea } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type Control, Controller } from 'react-hook-form';
import { CONTACT_LIMITS, type ContactFormData, FROM_DIRECTORY_HINT } from './contact-form';

type ContactTextFieldName = 'name' | 'jobTitle' | 'email';

const MAX_LENGTH = { name: CONTACT_LIMITS.name, jobTitle: CONTACT_LIMITS.jobTitle, email: CONTACT_LIMITS.email };

interface ContactTextFieldProps {
  control: Control<ContactFormData>;
  name: ContactTextFieldName;
  label: string;
  placeholder: string;
  /** A write is in flight, or the record has not seeded the form yet. */
  disabled: boolean;
  /** The directory owns the value: read-only, saying so under it. */
  fromDirectory?: boolean;
  required?: boolean;
}

/** A one-line field of Add Contact and Edit Profile. */
export function ContactTextField({
  control,
  name,
  label,
  placeholder,
  disabled,
  fromDirectory = false,
  required = false,
}: ContactTextFieldProps) {
  // `disabled` goes on the core input, never on the Controller: react-hook-form would strip the field from the
  // submitted values, and the diff would read it as cleared.
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState: { error } }) => (
        <Input
          label={label}
          labelVariant="large"
          aria-label={label}
          type={name === 'email' ? 'email' : 'text'}
          placeholder={placeholder}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          disabled={disabled || fromDirectory}
          maxLength={MAX_LENGTH[name]}
          required={required}
          invalid={!!error}
          error={error?.message ?? (fromDirectory ? FROM_DIRECTORY_HINT : undefined)}
          errorVariant={error ? 'error' : 'muted'}
        />
      )}
    />
  );
}

/** The person's notes: kept in OpenFrame for everyone, a directory never sends them. */
export function ContactNotesField({ control, disabled }: { control: Control<ContactFormData>; disabled: boolean }) {
  return (
    <Controller
      name="notes"
      control={control}
      render={({ field, fieldState: { error } }) => (
        <Textarea
          label="Notes"
          labelVariant="large"
          aria-label="Notes"
          rows={4}
          placeholder="Anything the team should know about this person"
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          disabled={disabled}
          maxLength={CONTACT_LIMITS.notes}
          invalid={!!error}
          error={error?.message}
          className="min-h-[96px] resize-y"
        />
      )}
    />
  );
}
