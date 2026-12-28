import type { CreateContactInput } from '@/__generated__/useAddContactFormMutation.graphql';
import { PhoneType } from '@/generated/schema-enums';
import {
  CONTACT_DEFAULT_VALUES,
  type ContactFormData,
  contactFieldsSchema,
  type PhoneRow,
  PICK_CUSTOMER_MESSAGE,
  toPhoneInputs,
} from '../user-edit/contact-form';

/**
 * Add Contact (CONTRACT.md 0.12 §1, `createContact`): a person with no account, at one customer (D14). In a customer's
 * Users tab the customer is that one; on `/users` the form asks for it.
 */

export const ADD_CONTACT_TITLE = 'Add Contact';

/** A new contact's phone row: the one the form opens with, and each one Add Phone adds. */
export const NEW_PHONE_ROW: PhoneRow = { number: '', type: PhoneType.MOBILE, source: null };

export const ADD_CONTACT_DEFAULT_VALUES: ContactFormData = { ...CONTACT_DEFAULT_VALUES, phones: [NEW_PHONE_ROW] };

/** The shared checks, and a customer picked when the page does not give one. */
export function addContactSchema(organizationId: string | undefined) {
  return contactFieldsSchema().superRefine((values, ctx) => {
    if (!organizationId && values.customerId === '') {
      ctx.addIssue({ code: 'custom', path: ['customerId'], message: PICK_CUSTOMER_MESSAGE });
    }
  });
}

/** What Add Contact sends: the trimmed name, and each other field only when it was filled in. */
export function toCreateContactInput(values: ContactFormData, organizationId: string | undefined): CreateContactInput {
  const optional = (value: string) => {
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  };
  const phones = toPhoneInputs(values.phones);
  return {
    organizationId: organizationId ?? values.customerId,
    displayName: values.name.trim(),
    jobTitle: optional(values.jobTitle),
    email: optional(values.email),
    phones: phones.length > 0 ? phones : undefined,
    notes: optional(values.notes),
  };
}
