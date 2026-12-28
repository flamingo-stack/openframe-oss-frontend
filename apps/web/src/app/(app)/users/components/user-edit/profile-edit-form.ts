import { graphql, readInlineData } from 'react-relay';
import type {
  profileEditForm_profile$data,
  profileEditForm_profile$key,
} from '@/__generated__/profileEditForm_profile.graphql';
import type { UpdateProfileInput } from '@/__generated__/useProfileEditFormMutation.graphql';
import { FieldSource, ProfileField } from '@/generated/schema-enums';
import { toCustomerOption } from '@/graphql/directory/customer-option';
import { getFullImageUrl } from '@/lib/image-url';
import { directoryNames, isKeptLink } from '../../utils/person-presentation';
import { isLiveLink } from '../../utils/profile-presentation';
import {
  type ContactCustomer,
  type ContactFormData,
  contactFieldsSchema,
  CUSTOMER_REQUIRED_MESSAGE,
  keptAliases,
  type LockableContactField,
  toPhoneInputs,
  UNNAMED_DIRECTORY,
} from './contact-form';

/**
 * Edit Profile (CONTRACT.md 0.12 §1, `updateProfile`; §2, "User page"): what OpenFrame keeps of a person. For a person
 * with a live directory account the name, title, email and the synced phones are the directory's and read-only; the
 * aliases, the phones added by hand, the notes and the customers set by hand are editable for everyone.
 */
const profileEditFormFragment = graphql`
  fragment profileEditForm_profile on Profile @inline {
    id
    displayName
    jobTitle
    email
    aliases
    notes
    editableFields
    linkedAccounts {
      system
      state
    }
    phones {
      number
      type
      source
    }
    customerLinks {
      source
      customer {
        ...customerOption_organization
      }
    }
  }
`;

export const EDIT_PROFILE_TITLE = 'Edit Profile';

/** What the page knows about the person it edits, read once per answer so `useSeedForm` seeds once per answer. */
export interface ProfileEditRecord {
  id: string;
  displayName: string;
  editableFields: readonly string[];
  /**
   * Where the locked values come from: "Microsoft 365", or "Microsoft 365 and Google Workspace" for a person in both, as
   * a value does not say which of them it is from.
   */
  directory: string;
  /** The customers a directory rule gives: locked, the sync owns them (D17). */
  directoryCustomers: ContactCustomer[];
  values: ContactFormData;
}

type Profile = Omit<profileEditForm_profile$data, ' $fragmentType'>;

function toContactCustomer(link: Profile['customerLinks'][number]): ContactCustomer {
  const { organizationId, name, image } = toCustomerOption(link.customer);
  return { id: organizationId, name, imageUrl: getFullImageUrl(image?.imageUrl, image?.hash) };
}

export function toProfileEditRecord(profile: Profile): ProfileEditRecord {
  const live = profile.linkedAccounts.filter(link => isLiveLink(link.state));
  // Deleted from every directory: what is still locked came from those.
  const from = live.length > 0 ? live : profile.linkedAccounts.filter(link => isKeptLink(link.state));
  const directoryLinks = profile.customerLinks.filter(link => link.source === FieldSource.DIRECTORY);
  const handLinks = profile.customerLinks.filter(link => link.source !== FieldSource.DIRECTORY);
  return {
    id: profile.id,
    displayName: profile.displayName,
    editableFields: profile.editableFields,
    directory: from.length > 0 ? directoryNames(from.map(link => link.system)) : UNNAMED_DIRECTORY,
    directoryCustomers: directoryLinks.map(toContactCustomer),
    values: {
      customerId: '',
      name: profile.displayName,
      jobTitle: profile.jobTitle ?? '',
      email: profile.email ?? '',
      phones: profile.phones.map(({ number, type, source }) => ({ number, type, source })),
      aliases: profile.aliases.map(value => ({ value })),
      notes: profile.notes ?? '',
      handCustomers: handLinks.map(toContactCustomer),
    },
  };
}

export function readProfileEditRecord(ref: profileEditForm_profile$key): ProfileEditRecord {
  return toProfileEditRecord(readInlineData(profileEditFormFragment, ref));
}

const PROFILE_FIELD = {
  name: ProfileField.DISPLAY_NAME,
  jobTitle: ProfileField.JOB_TITLE,
  email: ProfileField.EMAIL,
  phones: ProfileField.PHONES,
  aliases: ProfileField.ALIASES,
  notes: ProfileField.NOTES,
} as const satisfies Record<LockableContactField, ProfileField>;

/** What the form locks and what Save leaves out: a field `editableFields` does not hold. */
export function profileFieldLocked(record: ProfileEditRecord, field: LockableContactField): boolean {
  return !record.editableFields.includes(PROFILE_FIELD[field]);
}

/** The person has a live directory account: its name, title and email are the directory's (F17). */
export function hasDirectoryFields(record: ProfileEditRecord): boolean {
  return (['name', 'jobTitle', 'email'] as const).some(field => profileFieldLocked(record, field));
}

/** Why part of the form is locked; null for a contact, whose every field is OpenFrame's. */
export function profileEditNotice(record: ProfileEditRecord): { title: string; description: string } | null {
  if (!hasDirectoryFields(record)) return null;
  return {
    title: 'Directory fields are locked',
    description:
      `The name, title, email and the synced phones come from ${record.directory} and are refreshed at each sync: ` +
      'change them there. The other addresses, the phones added here, the notes and the customers added here are kept ' +
      'in OpenFrame.',
  };
}

/** The checks of Edit Profile: the shared ones on the fields it can change, and at least one customer left (Q50). */
export function profileEditSchema(record: ProfileEditRecord) {
  return contactFieldsSchema(field => profileFieldLocked(record, field)).superRefine((values, ctx) => {
    if (record.directoryCustomers.length === 0 && values.handCustomers.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['handCustomers'], message: CUSTOMER_REQUIRED_MESSAGE });
    }
  });
}

const sameList = <T>(a: readonly T[], b: readonly T[]) => JSON.stringify(a) === JSON.stringify(b);

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every(value => b.includes(value));

/** `null` clears `jobTitle`, `email` and `notes` (CONTRACT.md 0.12 §1); `''` would be refused or stored blank. */
const clearable = (value: string) => (value === '' ? null : value);

/**
 * What Save sends, or null when nothing changed. Only what changed goes out, and only fields the person's
 * `editableFields` holds: an absent field is unchanged. The phones go as the whole list, the directory's among them
 * unchanged; the aliases as the whole list; the customers as the ones set by hand.
 */
export function toUpdateProfileInput(record: ProfileEditRecord, values: ContactFormData): UpdateProfileInput | null {
  const stored = record.values;
  const open = (field: LockableContactField) => !profileFieldLocked(record, field);
  const changes: Omit<UpdateProfileInput, 'id'> = {};

  const name = values.name.trim();
  if (open('name') && name !== stored.name.trim()) changes.displayName = name;
  for (const field of ['jobTitle', 'email', 'notes'] as const) {
    const value = values[field].trim();
    if (open(field) && value !== stored[field].trim()) changes[field] = clearable(value);
  }
  const phones = toPhoneInputs(values.phones);
  if (open('phones') && !sameList(phones, toPhoneInputs(stored.phones))) changes.phones = phones;
  const aliases = keptAliases(values.aliases);
  if (open('aliases') && !sameList(aliases, keptAliases(stored.aliases))) changes.aliases = aliases;
  const customerIds = values.handCustomers.map(customer => customer.id);
  if (
    !sameSet(
      customerIds,
      stored.handCustomers.map(customer => customer.id),
    )
  ) {
    changes.organizationIds = customerIds;
  }

  return Object.keys(changes).length > 0 ? { id: record.id, ...changes } : null;
}
