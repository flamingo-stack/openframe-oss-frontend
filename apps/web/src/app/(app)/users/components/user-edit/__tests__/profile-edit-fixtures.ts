import { FieldSource, LinkedAccountState, LinkedSystem, PhoneType, ProfileField } from '@/generated/schema-enums';
import { type ProfileEditRecord, toProfileEditRecord } from '../profile-edit-form';

type Profile = Parameters<typeof toProfileEditRecord>[0];

/** Every field OpenFrame keeps: a contact, with no live directory account. */
export const CONTACT_FIELDS = Object.values(ProfileField);

/** What a person with a live directory account may change (the schema's `editableFields` description). */
export const SYNCED_FIELDS = [ProfileField.ALIASES, ProfileField.NOTES, ProfileField.PHONES];

const customer = (organizationId: string, name: string) => ({ organizationId, name, image: null });

/** The person's account in a directory, live unless said. */
export const link = (system: LinkedSystem, state: LinkedAccountState = LinkedAccountState.ACTIVE) => ({
  system,
  state,
});

/**
 * A profile as the fragment reads it, the nested `customerOption_organization` fields flat (the tests' `readInlineData`
 * hands the node back).
 */
export function profile(changes: Partial<Record<keyof Profile, unknown>> = {}): Profile {
  return {
    id: 'profile-1',
    displayName: 'Sam Okafor',
    jobTitle: 'Office Manager',
    email: 'sam@acme.io',
    aliases: ['s.okafor@acme.io'],
    notes: null,
    editableFields: CONTACT_FIELDS,
    linkedAccounts: [],
    phones: [{ number: '+1 555 0100', type: PhoneType.WORK, source: FieldSource.HAND }],
    customerLinks: [{ source: FieldSource.HAND, customer: customer('org-1', 'Acme') }],
    ...changes,
  } as unknown as Profile;
}

/** A person synced from a directory: the name, title, email and one phone are the directory's. */
export function syncedProfile(changes: Partial<Record<keyof Profile, unknown>> = {}): Profile {
  return profile({
    editableFields: SYNCED_FIELDS,
    linkedAccounts: [link(LinkedSystem.MICROSOFT_365)],
    phones: [
      { number: '+1 555 0199', type: PhoneType.MOBILE, source: FieldSource.DIRECTORY },
      { number: '+1 555 0100', type: PhoneType.WORK, source: FieldSource.HAND },
    ],
    customerLinks: [
      { source: FieldSource.DIRECTORY, customer: customer('org-1', 'Acme') },
      { source: FieldSource.HAND, customer: customer('org-2', 'Globex') },
    ],
    ...changes,
  });
}

export const contactRecord = (changes?: Partial<Record<keyof Profile, unknown>>): ProfileEditRecord =>
  toProfileEditRecord(profile(changes));

export const syncedRecord = (changes?: Partial<Record<keyof Profile, unknown>>): ProfileEditRecord =>
  toProfileEditRecord(syncedProfile(changes));
