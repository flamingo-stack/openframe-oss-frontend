import { describe, expect, it, vi } from 'vitest';
import { FieldSource, LinkedAccountState, LinkedSystem, PhoneType, ProfileField } from '@/generated/schema-enums';

// The fragment sits beside the pure mappers under test; the tag would throw at module scope on import. Nothing here
// reads it. `readInlineData` hands the node back: the fixtures carry the nested fragments' fields flat.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
}));

import { contactRecord, link, syncedRecord } from './__tests__/profile-edit-fixtures';
import { CUSTOMER_REQUIRED_MESSAGE, type ContactFormData, EMPTY_PHONE_ROW } from './contact-form';
import {
  hasDirectoryFields,
  type ProfileEditRecord,
  profileEditNotice,
  profileEditSchema,
  profileFieldLocked,
  toUpdateProfileInput,
} from './profile-edit-form';

function saved(record: ProfileEditRecord, changes: Partial<ContactFormData>) {
  return toUpdateProfileInput(record, { ...record.values, ...changes });
}

describe('toProfileEditRecord', () => {
  it('seeds the form from the profile, its blanks as empty fields', () => {
    const { values } = contactRecord({ jobTitle: null, email: null, notes: null });
    expect(values).toMatchObject({ name: 'Sam Okafor', jobTitle: '', email: '', notes: '', customerId: '' });
    expect(values.aliases).toEqual([{ value: 's.okafor@acme.io' }]);
  });

  it("keeps the directory's customers apart from the ones set by hand", () => {
    const record = syncedRecord();
    expect(record.directoryCustomers.map(customer => customer.id)).toEqual(['org-1']);
    expect(record.values.handCustomers).toEqual([{ id: 'org-2', name: 'Globex', imageUrl: undefined }]);
  });
});

describe('which fields are locked', () => {
  it('locks nothing on a contact, and says nothing', () => {
    const record = contactRecord();
    expect(profileFieldLocked(record, 'name')).toBe(false);
    expect(hasDirectoryFields(record)).toBe(false);
    expect(profileEditNotice(record)).toBeNull();
  });

  it("locks a synced person's name, title and email, and says where they change", () => {
    const record = syncedRecord();
    expect(['name', 'jobTitle', 'email'].map(field => profileFieldLocked(record, field as 'name'))).toEqual([
      true,
      true,
      true,
    ]);
    expect(['phones', 'aliases', 'notes'].map(field => profileFieldLocked(record, field as 'notes'))).toEqual([
      false,
      false,
      false,
    ]);
    expect(profileEditNotice(record)?.title).toBe('Directory fields are locked');
    expect(profileEditNotice(record)?.description).toContain('come from Microsoft 365 and are refreshed at each sync');
  });

  it('names the directory the values come from: both of two, a live one over a gone one', () => {
    const { MICROSOFT_365, GOOGLE_WORKSPACE } = LinkedSystem;
    const { GONE, UNLINKED } = LinkedAccountState;
    const directoryOf = (...linkedAccounts: ReturnType<typeof link>[]) => syncedRecord({ linkedAccounts }).directory;
    expect(directoryOf(link(GOOGLE_WORKSPACE))).toBe('Google Workspace');
    expect(directoryOf(link(MICROSOFT_365), link(GOOGLE_WORKSPACE))).toBe('Microsoft 365 and Google Workspace');
    expect(directoryOf(link(MICROSOFT_365, GONE), link(GOOGLE_WORKSPACE))).toBe('Google Workspace');
    expect(directoryOf(link(MICROSOFT_365, GONE))).toBe('Microsoft 365');
    expect(directoryOf(link(MICROSOFT_365, UNLINKED))).toBe('the directory');
  });
});

describe('profileEditSchema', () => {
  it('keeps at least one customer on a contact', () => {
    const record = contactRecord();
    const result = profileEditSchema(record).safeParse({ ...record.values, handCustomers: [] });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ path: ['handCustomers'], message: CUSTOMER_REQUIRED_MESSAGE }),
    ]);
  });

  it('lets a synced person lose the customers set by hand: the directory gives one', () => {
    const record = syncedRecord();
    expect(profileEditSchema(record).safeParse({ ...record.values, handCustomers: [] }).success).toBe(true);
  });

  it("does not check a synced person's name: the directory's, never sent", () => {
    const record = syncedRecord({ displayName: 'n'.repeat(300) });
    expect(profileEditSchema(record).safeParse(record.values).success).toBe(true);
  });

  it('saves the notes of a person whose locked phones and addresses a sync took past the limits', () => {
    const record = syncedRecord({
      editableFields: [ProfileField.NOTES],
      phones: Array.from({ length: 12 }, (_, index) => ({
        number: `+1 555 01${index}`,
        type: PhoneType.WORK,
        source: FieldSource.DIRECTORY,
      })),
      aliases: Array.from({ length: 21 }, (_, index) => `a${index}@acme.io`),
    });
    const values = { ...record.values, notes: 'Prefers calls' };
    expect(profileEditSchema(record).safeParse(values).success).toBe(true);
    expect(toUpdateProfileInput(record, values)).toEqual({ id: 'profile-1', notes: 'Prefers calls' });
  });
});

describe('toUpdateProfileInput', () => {
  it('is null when nothing changed, blank rows and spaces aside', () => {
    const record = contactRecord();
    expect(saved(record, {})).toBeNull();
    expect(saved(record, { name: ' Sam Okafor ', phones: [...record.values.phones, EMPTY_PHONE_ROW] })).toBeNull();
  });

  it('sends only what changed, and null for a field cleared', () => {
    expect(saved(contactRecord(), { jobTitle: '  ', name: 'Samuel Okafor' })).toEqual({
      id: 'profile-1',
      displayName: 'Samuel Okafor',
      jobTitle: null,
    });
  });

  it('sends the phones as the whole list, the directory phone among them unchanged', () => {
    const record = syncedRecord();
    const phones = [...record.values.phones, { number: ' +1 555 0123 ', type: PhoneType.HOME, source: null }];
    expect(saved(record, { phones })).toEqual({
      id: 'profile-1',
      phones: [
        { number: '+1 555 0199', type: PhoneType.MOBILE },
        { number: '+1 555 0100', type: PhoneType.WORK },
        { number: '+1 555 0123', type: PhoneType.HOME },
      ],
    });
  });

  it('never sends a field the directory locks, whatever the form holds', () => {
    expect(saved(syncedRecord(), { name: 'Someone Else', email: 'other@acme.io' })).toBeNull();
  });

  it('sends the other addresses trimmed, as the whole list', () => {
    expect(saved(contactRecord(), { aliases: [{ value: ' sam@home.io ' }, { value: 's.okafor@acme.io' }] })).toEqual({
      id: 'profile-1',
      aliases: ['sam@home.io', 's.okafor@acme.io'],
    });
  });

  it('sends the customers set by hand when the set changes, not when only their order does', () => {
    const record = syncedRecord();
    const globex = { id: 'org-2', name: 'Globex', imageUrl: undefined };
    const initech = { id: 'org-3', name: 'Initech' };
    expect(saved(record, { handCustomers: [initech, globex] })).toEqual({
      id: 'profile-1',
      organizationIds: ['org-3', 'org-2'],
    });
    expect(saved(record, { handCustomers: [] })).toEqual({ id: 'profile-1', organizationIds: [] });

    const two = toUpdateProfileInput(
      { ...record, values: { ...record.values, handCustomers: [globex, initech] } },
      { ...record.values, handCustomers: [initech, globex] },
    );
    expect(two).toBeNull();
  });
});
