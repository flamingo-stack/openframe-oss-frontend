'use no memo';

import { type Control, useFieldArray, useFormState } from 'react-hook-form';
import { CONTACT_LIMITS, type ContactFormData } from '../contact-form';

/** What the controls of one phone row take, on Edit Profile and in Add Contact. */
export interface PhoneControlProps {
  control: Control<ContactFormData>;
  /** The row's place in the form's `phones`. */
  index: number;
  disabled: boolean;
  /** A visible label over the control; absent, the row is named to a screen reader alone. */
  label?: string;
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
