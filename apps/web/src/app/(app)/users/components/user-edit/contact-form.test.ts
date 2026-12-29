import { describe, expect, it, vi } from 'vitest';
import { FieldSource, PhoneType } from '@/generated/schema-enums';
import {
  CONTACT_DEFAULT_VALUES,
  type ContactFormData,
  contactErrorMessage,
  contactFieldsSchema,
  contactFormFieldOfInput,
  EMAIL_INVALID_MESSAGE,
  keptAliases,
  keptPhoneRows,
  NAME_REQUIRED_MESSAGE,
  type PhoneRow,
  phoneTypeChoices,
  placeContactErrors,
  TOO_MANY_ALIASES_MESSAGE,
  TOO_MANY_PHONES_MESSAGE,
  toPhoneInputs,
} from './contact-form';

const typed = (number: string, type: string = PhoneType.WORK): PhoneRow => ({ number, type, source: null });
const synced = (number: string): PhoneRow => ({ number, type: PhoneType.MOBILE, source: FieldSource.DIRECTORY });

const values = (changes: Partial<ContactFormData>): ContactFormData => ({
  ...CONTACT_DEFAULT_VALUES,
  name: 'Sam Okafor',
  ...changes,
});

/** The messages the schema raises, by the path they are raised at. */
function issues(schema: ReturnType<typeof contactFieldsSchema>, data: ContactFormData): Record<string, string> {
  const result = schema.safeParse(data);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map(issue => [issue.path.join('.'), issue.message]));
}

describe('keptPhoneRows and toPhoneInputs', () => {
  it('drop the rows left blank, keep every directory phone, and trim what was typed', () => {
    const rows = [typed('  +1 555 0100 '), typed('   '), synced(''), synced(' +1 555 0199 ')];
    expect(keptPhoneRows(rows)).toHaveLength(3);
    expect(toPhoneInputs(rows)).toEqual([
      { number: '+1 555 0100', type: PhoneType.WORK },
      { number: '', type: PhoneType.MOBILE },
      // A directory phone goes back exactly as it came: the backend refuses one sent changed.
      { number: ' +1 555 0199 ', type: PhoneType.MOBILE },
    ]);
  });
});

describe('keptAliases', () => {
  it('trims each address and drops the blank rows', () => {
    expect(keptAliases([{ value: ' a@x.io ' }, { value: '' }, { value: 'b@x.io' }])).toEqual(['a@x.io', 'b@x.io']);
  });
});

describe('contactFieldsSchema', () => {
  it('passes a contact with a name alone', () => {
    expect(issues(contactFieldsSchema(), values({}))).toEqual({});
  });

  it('asks for a name, and a valid address when one is typed', () => {
    expect(issues(contactFieldsSchema(), values({ name: '  ', email: 'sam@' }))).toEqual({
      name: NAME_REQUIRED_MESSAGE,
      email: EMAIL_INVALID_MESSAGE,
    });
  });

  it('holds the fields to the contract limits', () => {
    const found = issues(
      contactFieldsSchema(),
      values({ name: 'n'.repeat(201), notes: 'n'.repeat(2001), phones: [typed('1'.repeat(51))] }),
    );
    expect(found).toEqual({
      name: 'Use up to 200 characters.',
      notes: 'Use up to 2,000 characters.',
      'phones.0.number': 'Use up to 50 characters.',
    });
  });

  it('counts the phones a save keeps, not the blank rows', () => {
    const ten = Array.from({ length: 10 }, (_, index) => typed(`+1 555 01${index}`));
    expect(issues(contactFieldsSchema(), values({ phones: [...ten, typed('')] }))).toEqual({});
    expect(issues(contactFieldsSchema(), values({ phones: [...ten, typed('+1 555 0999')] }))).toEqual({
      phones: TOO_MANY_PHONES_MESSAGE,
    });
  });

  it('checks each other address and their number', () => {
    expect(issues(contactFieldsSchema(), values({ aliases: [{ value: 'not an address' }] }))).toEqual({
      'aliases.0.value': EMAIL_INVALID_MESSAGE,
    });
    const many = Array.from({ length: 21 }, (_, index) => ({ value: `a${index}@x.io` }));
    expect(issues(contactFieldsSchema(), values({ aliases: many }))).toEqual({ aliases: TOO_MANY_ALIASES_MESSAGE });
  });

  it('does not check a field the directory locks: its value is never sent', () => {
    const locked = contactFieldsSchema(field => field === 'name' || field === 'email');
    expect(issues(locked, values({ name: '', email: 'from a sync' }))).toEqual({});
  });

  it('does not check locked phones or addresses, however many a sync brought', () => {
    const phones = Array.from({ length: 12 }, (_, index) => typed(`+1 555 01${index}`));
    const aliases = [
      ...Array.from({ length: 21 }, (_, index) => ({ value: `a${index}@x.io` })),
      { value: 'no @ here' },
    ];
    const locked = contactFieldsSchema(field => field === 'phones' || field === 'aliases');
    expect(issues(locked, values({ phones, aliases }))).toEqual({});
    // Open, the same lists are refused: only the lock lets them through.
    expect(Object.keys(issues(contactFieldsSchema(), values({ phones, aliases }))).sort()).toEqual([
      'aliases',
      'aliases.21.value',
      'phones',
    ]);
  });

  it('does not check a directory phone, which goes back unchanged', () => {
    expect(issues(contactFieldsSchema(), values({ phones: [synced('1'.repeat(60))] }))).toEqual({});
  });
});

describe('phoneTypeChoices', () => {
  it('offers mobile, work and home, and keeps a stored type that is none of them', () => {
    expect(phoneTypeChoices(PhoneType.HOME)).toEqual([PhoneType.MOBILE, PhoneType.WORK, PhoneType.HOME]);
    expect(phoneTypeChoices(PhoneType.OTHER)).toEqual([
      PhoneType.MOBILE,
      PhoneType.WORK,
      PhoneType.HOME,
      PhoneType.OTHER,
    ]);
  });
});

describe('contactErrorMessage', () => {
  it('says what to do about a customer deleted meanwhile, and how many phones fit', () => {
    expect(contactErrorMessage({ code: 'ORGANIZATION_NOT_FOUND', message: '' })).toBe(
      'This customer no longer exists. Refresh the page.',
    );
    expect(TOO_MANY_PHONES_MESSAGE).toBe('You can add up to 10 phone numbers.');
  });

  it('words each refusal with the contract working message', () => {
    expect(contactErrorMessage({ code: 'EMAIL_TAKEN', message: 'taken' })).toBe(
      'This address already belongs to another person.',
    );
    expect(contactErrorMessage({ code: 'NOT_A_CONTACT', message: 'no' })).toBe('This cannot be done for this person.');
  });

  it("names the directory that owns the field, or says 'the directory' where none is known", () => {
    const refusal = { code: 'FIELD_NOT_EDITABLE', message: 'no' };
    expect(contactErrorMessage(refusal, 0, 'Microsoft 365')).toBe('This comes from Microsoft 365. Change it there.');
    expect(contactErrorMessage(refusal)).toBe('This comes from the directory. Change it there.');
  });

  it('tells a blank phone from too many phones', () => {
    expect(contactErrorMessage({ code: 'PHONE_INVALID', message: '' }, 2)).toBe('Enter a phone number.');
    expect(contactErrorMessage({ code: 'PHONE_INVALID', message: '' }, 11)).toBe(TOO_MANY_PHONES_MESSAGE);
  });

  it("falls back to the API's own words for a code this build does not know", () => {
    expect(contactErrorMessage({ code: 'SOMETHING_NEW', message: 'New refusal.' })).toBe('New refusal.');
    expect(contactErrorMessage({ code: 'SOMETHING_NEW', message: '' })).toBe('Try again in a moment.');
  });
});

describe('contactFormFieldOfInput', () => {
  it('maps the input fields to the form fields, and nothing else', () => {
    expect(contactFormFieldOfInput('displayName')).toBe('name');
    expect(contactFormFieldOfInput('organizationId')).toBe('customerId');
    expect(contactFormFieldOfInput('organizationIds')).toBe('handCustomers');
    expect(contactFormFieldOfInput('aliases')).toBe('aliases');
    expect(contactFormFieldOfInput('id')).toBeNull();
    expect(contactFormFieldOfInput(null)).toBeNull();
  });
});

describe('placeContactErrors', () => {
  it('puts each refusal at its field and returns every message once', () => {
    const setError = vi.fn();
    const description = placeContactErrors(
      [
        { code: 'EMAIL_TAKEN', message: '', field: 'email' },
        { code: 'EMAIL_INVALID', message: '', field: 'aliases' },
        { code: 'EMAIL_INVALID', message: '', field: 'email' },
        { code: 'PROFILE_NOT_FOUND', message: '', field: null },
      ],
      0,
      setError,
    );
    expect(setError.mock.calls).toEqual([
      ['email', 'This address already belongs to another person.'],
      ['aliases', EMAIL_INVALID_MESSAGE],
      ['email', EMAIL_INVALID_MESSAGE],
    ]);
    expect(description).toBe(
      'This address already belongs to another person. Enter a valid email address. This person no longer exists.',
    );
  });
});
