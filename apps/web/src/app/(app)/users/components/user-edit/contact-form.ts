import { z } from 'zod';
import { FieldSource, PhoneType } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatCount } from '@/lib/format-number';
import { ORGANIZATION_NOT_FOUND_MESSAGE } from '../../utils/refusal-messages';

/**
 * What Add Contact and Edit Profile share (CONTRACT.md 0.12 §1 and §4): the fields of a person that OpenFrame keeps, the
 * limits the backend holds them to, and the refusals it answers with, in the words of Figma "IAM" 10.1.
 */

/** Engineering defaults of CONTRACT.md 0.12 §4 ("Limits"); the backend refuses more. */
export const CONTACT_LIMITS = {
  name: 200,
  jobTitle: 200,
  email: 320,
  phone: 50,
  phones: 10,
  notes: 2000,
  aliases: 20,
} as const;

/** One phone row of the form. `source` is the stored phone's (null for a row typed in this form). */
export interface PhoneRow {
  number: string;
  type: string;
  source: string | null;
}

/** One "Also receives email at" row; a field array needs objects. */
export interface AliasRow {
  value: string;
}

/** A customer the form names: its id, and its name and logo for the field. */
export interface ContactCustomer {
  id: string;
  name: string;
  imageUrl?: string;
}

/**
 * The values of both forms. Add Contact fills `customerId` (one customer, D14) and leaves the Edit-only fields empty;
 * Edit Profile fills `aliases` and `handCustomers` (the customers set by hand, D17) and leaves `customerId` empty. One
 * shape, so the field components serve both.
 */
export interface ContactFormData {
  customerId: string;
  name: string;
  jobTitle: string;
  email: string;
  phones: PhoneRow[];
  aliases: AliasRow[];
  notes: string;
  handCustomers: ContactCustomer[];
}

/** A form field the directory can lock (CONTRACT.md 0.12 §2: every `ProfileField` not in `editableFields`). */
export type LockableContactField = 'name' | 'jobTitle' | 'email' | 'phones' | 'aliases' | 'notes';

export const EMPTY_PHONE_ROW: PhoneRow = { number: '', type: PhoneType.WORK, source: null };

export const EMPTY_ALIAS_ROW: AliasRow = { value: '' };

export const CONTACT_DEFAULT_VALUES: ContactFormData = {
  customerId: '',
  name: '',
  jobTitle: '',
  email: '',
  phones: [],
  aliases: [],
  notes: '',
  handCustomers: [],
};

// For the refusals the form can also tell before it sends.
export const NAME_REQUIRED_MESSAGE = 'Enter a name.';
export const EMAIL_INVALID_MESSAGE = 'Enter a valid email address.';
export const PHONE_INVALID_MESSAGE = 'Enter a phone number.';
export const TOO_MANY_PHONES_MESSAGE = `You can add up to ${CONTACT_LIMITS.phones} phone numbers.`;
export const CUSTOMER_REQUIRED_MESSAGE = 'A person needs at least one customer.';
export const TOO_MANY_ALIASES_MESSAGE = `Add at most ${CONTACT_LIMITS.aliases} addresses.`;
export const PICK_CUSTOMER_MESSAGE = 'Pick a customer.';

/** The words for a person's directories where none is known by name. */
export const UNNAMED_DIRECTORY = 'the directory';

/** What a locked field says under it, and `FIELD_NOT_EDITABLE` (Figma IAM, 10.1): "This comes from Microsoft 365. …" */
export function fromDirectoryHint(directory: string): string {
  return `This comes from ${directory}. Change it there.`;
}

const tooLong = (max: number) => `Use up to ${formatCount(max)} characters.`;

const text = (max: number) => z.string().trim().max(max, tooLong(max));

// One @ between two non-blank parts and a dot after it: what the backend's EMAIL_INVALID refuses, told before Save.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Whether a trimmed value is an address; an empty one is no address and is not checked here. */
export function isEmailAddress(value: string): boolean {
  return EMAIL_PATTERN.test(value);
}

const email = text(CONTACT_LIMITS.email).refine(value => value === '' || isEmailAddress(value), {
  message: EMAIL_INVALID_MESSAGE,
});

/** A phone copied from a directory: read-only, and sent back unchanged (CONTRACT.md 0.12 §1, `updateProfile`). */
export function isDirectoryPhone(row: PhoneRow): boolean {
  return row.source === FieldSource.DIRECTORY;
}

/** The rows a save keeps: every directory phone, and each other row with a number. A row left blank is dropped. */
export function keptPhoneRows(rows: readonly PhoneRow[]): PhoneRow[] {
  return rows.filter(row => isDirectoryPhone(row) || row.number.trim() !== '');
}

/** The addresses a save keeps, trimmed; a row left blank is dropped. */
export function keptAliases(rows: readonly AliasRow[]): string[] {
  return rows.map(row => row.value.trim()).filter(value => value !== '');
}

const phoneRow = z.object({ number: z.string(), type: z.string(), source: z.string().nullable() });

const phoneRows = z.array(phoneRow).superRefine((rows, ctx) => {
  rows.forEach((row, index) => {
    if (!isDirectoryPhone(row) && row.number.trim().length > CONTACT_LIMITS.phone) {
      ctx.addIssue({
        code: 'custom',
        path: [index, 'number'],
        message: tooLong(CONTACT_LIMITS.phone),
      });
    }
  });
  if (keptPhoneRows(rows).length > CONTACT_LIMITS.phones) {
    ctx.addIssue({ code: 'custom', message: TOO_MANY_PHONES_MESSAGE });
  }
});

const aliasRows = z
  .array(z.object({ value: email }))
  .refine(rows => keptAliases(rows).length <= CONTACT_LIMITS.aliases, { message: TOO_MANY_ALIASES_MESSAGE });

const customers = z.array(z.object({ id: z.string(), name: z.string(), imageUrl: z.string().optional() }));

/**
 * The fields both forms check alike. A field the directory locks is not checked: its value is the directory's, never
 * sent changed, and a sync may hold more than the limit.
 */
export function contactFieldsSchema(locked: (field: LockableContactField) => boolean = () => false) {
  return z.object({
    customerId: z.string(),
    name: locked('name') ? z.string() : text(CONTACT_LIMITS.name).min(1, NAME_REQUIRED_MESSAGE),
    jobTitle: locked('jobTitle') ? z.string() : text(CONTACT_LIMITS.jobTitle),
    email: locked('email') ? z.string() : email,
    phones: locked('phones') ? z.array(phoneRow) : phoneRows,
    aliases: locked('aliases') ? z.array(z.object({ value: z.string() })) : aliasRows,
    notes: locked('notes') ? z.string() : text(CONTACT_LIMITS.notes),
    handCustomers: customers,
  });
}

/** The phones as the API takes them: in the form's order, typed ones trimmed, blank ones dropped. */
export function toPhoneInputs(rows: readonly PhoneRow[]): { number: string; type: PhoneType }[] {
  return keptPhoneRows(rows).map(row => ({
    number: isDirectoryPhone(row) ? row.number : row.number.trim(),
    type: row.type as PhoneType,
  }));
}

// The types a technician picks (the prototype's Add Contact and Edit); OTHER is for synced numbers of unknown kind.
const PICKABLE_PHONE_TYPES: readonly string[] = [PhoneType.MOBILE, PhoneType.WORK, PhoneType.HOME];

/** The types a row offers: the pickable ones, and the row's own when it is another (a stored OTHER). */
export function phoneTypeChoices(current: string): string[] {
  return PICKABLE_PHONE_TYPES.includes(current) ? [...PICKABLE_PHONE_TYPES] : [...PICKABLE_PHONE_TYPES, current];
}

/** A refusal as the API returns it in `userErrors` (CONTRACT.md 0.12 §4). */
export interface ContactUserError {
  readonly code: string;
  readonly message: string;
  readonly field?: string | null;
}

// TODO(FE question #13, PM): on EMAIL_TAKEN, whether to show who already has the address (a link to the profile, a
// join suggestion). Until PM answers: the working message at the email field, with no link.
const ERROR_MESSAGES = {
  PROFILE_NOT_FOUND: 'This person no longer exists.',
  ORGANIZATION_NOT_FOUND: ORGANIZATION_NOT_FOUND_MESSAGE,
  NAME_REQUIRED: NAME_REQUIRED_MESSAGE,
  EMAIL_INVALID: EMAIL_INVALID_MESSAGE,
  EMAIL_TAKEN: 'This address already belongs to another person.',
  PHONE_INVALID: PHONE_INVALID_MESSAGE,
  CUSTOMER_REQUIRED: CUSTOMER_REQUIRED_MESSAGE,
  NOT_A_CONTACT: 'This cannot be done for this person.',
  PROFILE_FOLDED: 'This person was joined with another. Open the other profile.',
} as const;

/**
 * The words for a refusal: the contract's working message for its code, the API's own for a code this build does not
 * know. `PHONE_INVALID` has two: a blank number, or more than 10 phones (`phonesSent`). `directory` names the one that
 * owns the person's fields.
 */
export function contactErrorMessage(error: ContactUserError, phonesSent = 0, directory = UNNAMED_DIRECTORY): string {
  if (error.code === 'PHONE_INVALID' && phonesSent > CONTACT_LIMITS.phones) return TOO_MANY_PHONES_MESSAGE;
  if (error.code === 'FIELD_NOT_EDITABLE') return fromDirectoryHint(directory);
  return presentationFor(ERROR_MESSAGES, error.code) ?? (error.message || 'Try again in a moment.');
}

const FORM_FIELD_OF_INPUT = {
  organizationId: 'customerId',
  organizationIds: 'handCustomers',
  displayName: 'name',
  jobTitle: 'jobTitle',
  email: 'email',
  phones: 'phones',
  aliases: 'aliases',
  notes: 'notes',
} as const satisfies Record<string, keyof ContactFormData>;

/** The form field a `userErrors[].field` names (CONTRACT.md 0.12 §4: the input field name); null for none or another. */
export function contactFormFieldOfInput(field: string | null | undefined): keyof ContactFormData | null {
  return presentationFor(FORM_FIELD_OF_INPUT, field) ?? null;
}

/** Each refusal at the field it names (`setError`); returns the toast's description, every message once. */
export function placeContactErrors(
  errors: readonly ContactUserError[],
  phonesSent: number,
  setError: (field: keyof ContactFormData, message: string) => void,
  directory?: string,
): string {
  const messages: string[] = [];
  for (const error of errors) {
    const message = contactErrorMessage(error, phonesSent, directory);
    const field = contactFormFieldOfInput(error.field);
    if (field) setError(field, message);
    if (!messages.includes(message)) messages.push(message);
  }
  return messages.join(' ');
}
