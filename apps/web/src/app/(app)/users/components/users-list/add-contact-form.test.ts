import { describe, expect, it } from 'vitest';
import { PhoneType } from '@/generated/schema-enums';
import { type ContactFormData, PICK_CUSTOMER_MESSAGE } from '../user-edit/contact-form';
import { ADD_CONTACT_DEFAULT_VALUES, addContactSchema, toCreateContactInput } from './add-contact-form';

const values = (changes: Partial<ContactFormData>): ContactFormData => ({
  ...ADD_CONTACT_DEFAULT_VALUES,
  name: 'Sam Okafor',
  ...changes,
});

describe('addContactSchema', () => {
  it('asks for a customer on /users', () => {
    const result = addContactSchema(undefined).safeParse(values({}));
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ path: ['customerId'], message: PICK_CUSTOMER_MESSAGE }),
    ]);
    expect(addContactSchema(undefined).safeParse(values({ customerId: 'org-1' })).success).toBe(true);
  });

  it("takes the customer of the Users tab it is opened from, with the form's empty phone row", () => {
    expect(addContactSchema('org-1').safeParse(values({})).success).toBe(true);
  });
});

describe('the form as it opens', () => {
  it('has one empty Mobile phone row', () => {
    expect(ADD_CONTACT_DEFAULT_VALUES.phones).toEqual([{ number: '', type: PhoneType.MOBILE, source: null }]);
  });
});

describe('toCreateContactInput', () => {
  it('sends the name and the customer, leaving out what was not filled in', () => {
    expect(toCreateContactInput(values({ customerId: 'org-2', jobTitle: '  ' }), undefined)).toEqual({
      organizationId: 'org-2',
      displayName: 'Sam Okafor',
      jobTitle: undefined,
      email: undefined,
      phones: undefined,
      notes: undefined,
    });
  });

  it("takes the page's customer over the field, and trims what was typed", () => {
    const input = toCreateContactInput(
      values({
        customerId: 'org-2',
        name: ' Sam Okafor ',
        email: ' sam@acme.io ',
        notes: ' Front desk ',
        phones: [
          { number: ' +1 555 0100 ', type: PhoneType.MOBILE, source: null },
          { number: '', type: PhoneType.WORK, source: null },
        ],
      }),
      'org-1',
    );
    expect(input).toEqual({
      organizationId: 'org-1',
      displayName: 'Sam Okafor',
      jobTitle: undefined,
      email: 'sam@acme.io',
      phones: [{ number: '+1 555 0100', type: PhoneType.MOBILE }],
      notes: 'Front desk',
    });
  });
});
