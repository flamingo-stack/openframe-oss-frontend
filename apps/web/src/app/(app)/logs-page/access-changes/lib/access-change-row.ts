import { graphql, readInlineData } from 'react-relay';
import type {
  accessChangeRow_change$data,
  accessChangeRow_change$key,
} from '@/__generated__/accessChangeRow_change.graphql';
import { matchReasonLabels } from '@/app/(app)/users/components/link-accounts/join-presentation';
import { duplicateReasonLabels, linkedSystemName } from '@/app/(app)/users/utils/profile-presentation';
import { AccessChangeAction, AccessChangeActorType, MachineUse } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { type Instant, parseInstant } from '@/lib/graphql-scalars';
import { routes } from '@/lib/routes';

/**
 * One line of Logs › Access changes (CONTRACT.md 0.12 §2, "Access changes line"): when, what, who did it, to whom, at
 * which customers, and the details the action carries (§5, "details keys per action"). The device actions of t6
 * (CONTRACT.md 0.15) carry `machineId` and `deviceName`; Spare and Shared also `previousUse`, and have no person.
 *
 * TODO(FE question #18, design): the frame, the columns and the copy of the Access changes tab. Until design draws it,
 * the columns are the backend's (time, action, actor, person, customers, details) and the words follow today's log
 * labels for the same actions (oss-lib `UnifiedEventType`, `AccessChangeLine`).
 */
const accessChangeRowFragment = graphql`
  fragment accessChangeRow_change on AccessChange @inline {
    id
    at
    action
    actorType
    actor {
      firstName
      lastName
      email
    }
    person {
      id
    }
    personName
    customers {
      name
    }
    details {
      key
      value
    }
  }
`;

export interface AccessChangeRow {
  id: string;
  /** Null while the row is a loading placeholder. */
  at?: Instant | null;
  actionLabel?: string;
  actorLabel?: string;
  /** Null for a device's own change (Device marked spare or shared): it has no person, the device is in the details. */
  personName?: string | null;
  /** The person's page; null once the person is gone (a removed contact keeps its name only). */
  personHref?: string | null;
  customers?: readonly string[];
  details?: string | null;
}

/**
 * The action's short name, as today's log names the same event. The two moves between Users and Left out are named as
 * the Users list names them (design, 28 Dec 2026); today's log still has the older words for them.
 */
const ACTION_LABELS = {
  [AccessChangeAction.PROFILE_CREATED]: 'Profile created',
  [AccessChangeAction.DIRECTORY_ACCOUNT_LINKED]: 'Account linked',
  [AccessChangeAction.DIRECTORY_ACCOUNT_UNLINKED]: 'Account unlinked',
  [AccessChangeAction.CONTACT_ADDED]: 'Contact added',
  [AccessChangeAction.PROFILE_UPDATED]: 'Profile updated',
  [AccessChangeAction.CONTACT_REMOVED]: 'Contact removed',
  [AccessChangeAction.ACCOUNT_MARKED_AS_PERSON]: 'Account moved to Users',
  [AccessChangeAction.PROFILE_MARKED_NOT_A_PERSON]: 'Account moved to Left out',
  [AccessChangeAction.POSSIBLE_DUPLICATE_DISMISSED]: 'Possible duplicate dismissed',
  [AccessChangeAction.PROFILES_JOINED]: 'Profiles joined',
  [AccessChangeAction.DEVICE_PRIMARY_USER_SET]: 'Primary user set',
  [AccessChangeAction.DEVICE_PRIMARY_USER_CLEARED]: 'Primary user cleared',
  [AccessChangeAction.DEVICE_SPARE_SET]: 'Device marked spare',
  [AccessChangeAction.DEVICE_SHARED_SET]: 'Device marked shared',
} satisfies Record<AccessChangeAction, string>;

/** An action this build does not know (a later phase's) reads as its code. */
export function accessChangeActionLabel(action: string): string {
  return presentationFor(ACTION_LABELS, action) ?? action;
}

const ACTOR_TYPE_LABELS = {
  [AccessChangeActorType.SYNC]: 'Directory sync',
  [AccessChangeActorType.MIGRATION]: 'Moved from the customer record',
  [AccessChangeActorType.TECHNICIAN]: 'A technician',
} satisfies Record<AccessChangeActorType, string>;

/** The technician of a change, as the fragment reads it. */
type ActorName = NonNullable<accessChangeRow_change$data['actor']>;

/** Who made the change: the technician by name (`actor` is null for SYNC and MIGRATION), else the actor type. */
export function accessChangeActorLabel(actorType: string, actor: ActorName | null | undefined): string {
  if (actor) return [actor.firstName, actor.lastName].filter(Boolean).join(' ') || actor.email;
  return presentationFor(ACTOR_TYPE_LABELS, actorType) ?? actorType;
}

// How a link was made, as today's log line says it (`AccessChangeLine.linkedTemplate`).
const LINK_EVIDENCE_NOTES: Record<string, string> = {
  VERIFIED_EMAIL: 'verified address',
  TECHNICIAN_DECISION: 'by a technician',
};
const LINKED_BY_SYNC_NOTE = 'created by the sync';

// The changed field names of PROFILE_UPDATED, in today's log words (`AccessChangeLine.FIELD_LABELS`).
const FIELD_LABELS: Record<string, string> = {
  displayName: 'name',
  jobTitle: 'title',
  organizationIds: 'customers',
};

type Details = ReadonlyMap<string, string>;

function listOf(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);
}

/** "Microsoft 365 · kai@contoso.com": the directory and the account's sign-in name, whichever the row carries. */
function accountLine(details: Details): string | null {
  const system = details.get('system');
  const parts = [system ? linkedSystemName(system) : null, details.get('signInName')];
  return parts.filter(Boolean).join(' · ') || null;
}

function withNote(line: string | null, note: string): string {
  return line ? `${line} (${note})` : note;
}

function linkedDetails(details: Details): string | null {
  const evidence = details.get('evidence');
  return withNote(accountLine(details), (evidence && LINK_EVIDENCE_NOTES[evidence]) || LINKED_BY_SYNC_NOTE);
}

function unlinkedDetails(details: Details): string | null {
  return withNote(accountLine(details), details.get('reason') === 'HAND' ? 'by a technician' : 'account gone');
}

function updatedDetails(details: Details): string | null {
  const fields = listOf(details.get('fields')).map(field => FIELD_LABELS[field] ?? field);
  return fields.length > 0 ? `Changed: ${fields.join(', ')}` : null;
}

function dismissedDetails(details: Details): string | null {
  const other = details.get('otherProfileName');
  const reasons = duplicateReasonLabels(listOf(details.get('reasons')));
  const line = other ? `Not the same person as ${other}` : 'Not the same person';
  return reasons.length > 0 ? `${line} (${reasons.join(', ')})` : line;
}

/** A join (Link accounts): the profile that folded into this person, and the hints the wizard matched them on. */
function joinedDetails(details: Details): string | null {
  const folded = details.get('foldedName');
  const reasons = matchReasonLabels(listOf(details.get('reasons'))).map(label => label.toLowerCase());
  const line = folded ? `Joined with ${folded}` : 'Joined with another profile';
  return reasons.length > 0 ? `${line} (${reasons.join(', ')})` : line;
}

// What a device was before Spare or Shared (`previousUse`), as the line after its name says it.
const PREVIOUS_USE_LABELS = {
  [MachineUse.PRIMARY_USER]: 'had a primary user',
  [MachineUse.SPARE]: 'was spare',
  [MachineUse.SHARED]: 'was shared',
  [MachineUse.UNASSIGNED]: 'nobody had decided',
} satisfies Record<MachineUse, string>;

/** The device a primary-user change is about, by the name it had then (`deviceName`), else its id. */
function deviceLine(details: Details): string {
  return details.get('deviceName') || details.get('machineId') || 'A device';
}

/** Primary user set: the device given to the person. */
function primaryUserSetDetails(details: Details): string {
  return `Device: ${deviceLine(details)}`;
}

/** Primary user cleared: the device the person lost, which is a spare now (O4). */
function primaryUserClearedDetails(details: Details): string {
  return `${deviceLine(details)} is a spare now`;
}

/** Device marked spare or shared: the device and what it was before (`previousUse`). */
function deviceUseDetails(details: Details): string {
  const previous = presentationFor(PREVIOUS_USE_LABELS, details.get('previousUse'));
  return previous ? `${deviceLine(details)} (${previous})` : deviceLine(details);
}

/** Every pair the row carries, for an action this build does not know. */
function rawDetails(details: Details): string | null {
  return [...details].map(([key, value]) => `${key}: ${value}`).join(' · ') || null;
}

/**
 * What the Details column says about one change, from the keys its action carries (CONTRACT.md 0.12 §5). Null when the
 * action carries nothing worth a line (Contact removed, Account moved to Left out).
 */
export function accessChangeDetails(
  action: string,
  actorType: string,
  details: readonly { key: string; value: string }[],
): string | null {
  const byKey: Details = new Map(details.map(({ key, value }) => [key, value]));
  switch (action) {
    case AccessChangeAction.PROFILE_CREATED:
    case AccessChangeAction.ACCOUNT_MARKED_AS_PERSON:
      return accountLine(byKey);
    case AccessChangeAction.DIRECTORY_ACCOUNT_LINKED:
      return linkedDetails(byKey);
    case AccessChangeAction.DIRECTORY_ACCOUNT_UNLINKED:
      return unlinkedDetails(byKey);
    case AccessChangeAction.CONTACT_ADDED:
      return actorType === AccessChangeActorType.MIGRATION ? ACTOR_TYPE_LABELS[AccessChangeActorType.MIGRATION] : null;
    case AccessChangeAction.PROFILE_UPDATED:
      return updatedDetails(byKey);
    case AccessChangeAction.POSSIBLE_DUPLICATE_DISMISSED:
      return dismissedDetails(byKey);
    case AccessChangeAction.PROFILES_JOINED:
      return joinedDetails(byKey);
    case AccessChangeAction.DEVICE_PRIMARY_USER_SET:
      return primaryUserSetDetails(byKey);
    case AccessChangeAction.DEVICE_PRIMARY_USER_CLEARED:
      return primaryUserClearedDetails(byKey);
    case AccessChangeAction.DEVICE_SPARE_SET:
    case AccessChangeAction.DEVICE_SHARED_SET:
      return deviceUseDetails(byKey);
    case AccessChangeAction.CONTACT_REMOVED:
    case AccessChangeAction.PROFILE_MARKED_NOT_A_PERSON:
      return null;
    default:
      return rawDetails(byKey);
  }
}

export function toAccessChangeRow(ref: accessChangeRow_change$key): AccessChangeRow {
  const change = readInlineData(accessChangeRowFragment, ref);
  return {
    id: change.id,
    at: change.at,
    actionLabel: accessChangeActionLabel(change.action),
    actorLabel: accessChangeActorLabel(change.actorType, change.actor),
    personName: change.personName,
    personHref: change.person ? routes.users.details(change.person.id) : null,
    customers: change.customers.map(customer => customer.name),
    details: accessChangeDetails(change.action, change.actorType, change.details),
  };
}

/** The row's time for its cell: null while it is a placeholder or the value cannot be read. */
export function accessChangeTime(row: AccessChangeRow): Date | null {
  return row.at ? parseInstant(row.at) : null;
}
