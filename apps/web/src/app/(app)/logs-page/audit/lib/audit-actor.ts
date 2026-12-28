import { AuditActorType, AuditOutcome } from '@/generated/schema-enums';

/** The actor fields of an audit event, as both the list and the event page read them. */
export interface AuditActorFields {
  actorType: AuditActorType;
  actorName?: string | null;
  actorEmail?: string | null;
  onBehalfOfName?: string | null;
  /** The device as it is now; null when it no longer exists. */
  device?: { displayName?: string | null; hostname?: string | null } | null;
  /** The device's name at the time of the event, kept after the device is deleted. */
  deviceName?: string | null;
}

/** The actor cell: the accountable person, then `secondary` ("via Mingo", "· OpenFrame staff") in the secondary tone, after a space. `primary` null = no actor ("—"). */
export interface AuditActorDisplay {
  primary: string | null;
  secondary: string | null;
}

/** The actor type's name for people (the Actor filter, the Actor type column and field). */
export const AUDIT_ACTOR_TYPE_LABELS: Record<AuditActorType, string> = {
  [AuditActorType.USER]: 'User',
  [AuditActorType.END_USER]: 'End user',
  [AuditActorType.MINGO]: 'Mingo',
  [AuditActorType.FAE]: 'Fae',
  [AuditActorType.API_KEY]: 'API key',
  [AuditActorType.DEVICE]: 'Device',
  [AuditActorType.SYSTEM]: 'System',
  [AuditActorType.STAFF]: 'OpenFrame staff',
  [AuditActorType.TOOL_ACCOUNT]: 'Tool account',
};

export const AUDIT_OUTCOME_LABELS: Record<AuditOutcome, string> = {
  [AuditOutcome.SUCCESS]: 'Success',
  [AuditOutcome.FAILURE]: 'Failure',
  [AuditOutcome.REFUSED]: 'Refused',
};

/** The lib `Tag` variant of an outcome. */
export const AUDIT_OUTCOME_TAG_VARIANT = {
  [AuditOutcome.SUCCESS]: 'success',
  [AuditOutcome.FAILURE]: 'error',
  [AuditOutcome.REFUSED]: 'warning',
} as const satisfies Record<AuditOutcome, string>;

const clean = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** The device as it is now, else its name at the time of the event (a deleted device). */
const deviceLabel = (fields: AuditActorFields): string | null =>
  clean(fields.device?.displayName) ?? clean(fields.device?.hostname) ?? clean(fields.deviceName);

/**
 * The system actor that starts a remote session once its request is approved, on behalf of the technician who asked
 * (`AuditSystemActor.REMOTE_ACCESS`; the start is the one event it writes). The other jobs that keep a person beside
 * them (a recording expired, a session swept) act by themselves, so they are named as the job.
 */
const REMOTE_ACCESS_ACTOR = 'remote-access';

/**
 * The accountable person behind an event (PM, 7 Dec): Mingo and Fae never appear alone.
 * - Mingo: "Kai Novak via Mingo" (the person who asked);
 * - Fae: "NW-LT-0455 via Fae" (the device, until the Client Identity Gateway);
 * - API key: "Kai Novak via API key" (its owner), or the key's name when no owner is stored;
 * - end user and device agent: the hostname;
 * - staff: "name · OpenFrame staff";
 * - system: the schedule or job name, but a remote session's start: "Kai Novak via remote access" (who asked for it);
 * - tool account: its name in the tool, else its email;
 * - user: the name, else the email;
 * - nothing stored: `primary` null, drawn as "—".
 * Every name is the one at the time of the event, except the device fallback: the device as it is now, else its name at
 * the time of the event once it is deleted.
 */
export function auditActorDisplay(fields: AuditActorFields): AuditActorDisplay {
  const name = clean(fields.actorName);
  const behalf = clean(fields.onBehalfOfName);
  switch (fields.actorType) {
    case AuditActorType.MINGO: {
      const who = behalf ?? name;
      return who ? { primary: who, secondary: 'via Mingo' } : { primary: 'Mingo', secondary: null };
    }
    case AuditActorType.FAE: {
      const who = behalf ?? deviceLabel(fields) ?? name;
      return who ? { primary: who, secondary: 'via Fae' } : { primary: 'Fae', secondary: null };
    }
    case AuditActorType.API_KEY:
      if (behalf) return { primary: behalf, secondary: 'via API key' };
      return { primary: name, secondary: null };
    case AuditActorType.END_USER:
    case AuditActorType.DEVICE:
      return { primary: name ?? deviceLabel(fields), secondary: null };
    case AuditActorType.STAFF:
      return { primary: name, secondary: name ? '· OpenFrame staff' : null };
    case AuditActorType.SYSTEM:
      if (behalf && name === REMOTE_ACCESS_ACTOR) return { primary: behalf, secondary: 'via remote access' };
      return { primary: name, secondary: null };
    case AuditActorType.TOOL_ACCOUNT:
    case AuditActorType.USER:
    default:
      return { primary: name ?? clean(fields.actorEmail), secondary: null };
  }
}
