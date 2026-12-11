import { graphql, readInlineData } from 'react-relay';
import type { auditRow_event$key } from '@/__generated__/auditRow_event.graphql';
import { AuditActorType, AuditOutcome } from '@/generated/schema-enums';
import { knownValue } from '@/lib/exhaustive-map';
import type { Instant } from '@/lib/graphql-scalars';
import { type AuditActorDisplay, auditActorDisplay } from './audit-actor';
import { auditCustomerText, auditDeviceText } from './audit-sentence';

/** The fields of an `AuditEvent` a list row reads: the list query spreads it, `toAuditRow` reads it. */
export const auditRowFragment = graphql`
  fragment auditRow_event on AuditEvent @inline {
    id
    eventId
    occurredAt
    action
    actionLabel
    outcome
    actorType
    actorName
    actorEmail
    onBehalfOfName
    sourceIp
    originTool
    correlationId
    parentEventId
    hasFailures
    organizationId
    organizationName
    organization {
      name
    }
    deviceId
    deviceName
    device {
      displayName
      hostname
    }
    targetType
    targetTypeLabel
    targetId
    targetName
  }
`;

/**
 * One row of the audit list, ready to draw. Everything but `id` is absent on a loading placeholder row
 * (`loadingPlaceholderRows`), so a cell reads every field as possibly missing.
 */
export interface AuditRow {
  /** The Relay id: the table's row id. */
  id: string;
  /** The stored id: what the event page's URL carries. */
  eventId?: string;
  occurredAt?: Instant;
  action?: string;
  actionLabel?: string;
  /** Null: a value this build does not know (the backend runs ahead); `outcomeCode` carries it. */
  outcome?: AuditOutcome | null;
  outcomeCode?: string;
  /** Null: a type this build does not know; `actorTypeCode` carries it. */
  actorType?: AuditActorType | null;
  actorTypeCode?: string;
  actor?: AuditActorDisplay;
  actorEmail?: string | null;
  /** The device's name as it is now; once it is deleted, its name at the time of the event, else its id. */
  device?: string | null;
  sourceIp?: string | null;
  originTool?: string | null;
  correlationId?: string | null;
  /** Another event started this one: the row carries the child mark. */
  isChild?: boolean;
  /** Something this event started failed or was refused. */
  hasFailures?: boolean;
  /** What it was done to: its name at the time, else its id. */
  target?: string | null;
  /**
   * The customer as it is now; once it is deleted, its name at the time of the event, else its id; the tenant's own
   * organization for an event of no customer.
   */
  customer?: string | null;
}

const clean = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** The integrated tools `originTool` names, as people call them. */
const ORIGIN_TOOL_LABELS: Record<string, string> = {
  FLEET: 'Fleet',
  MESHCENTRAL: 'MeshCentral',
  M365: 'Microsoft 365',
  GOOGLE: 'Google',
};

export function originToolLabel(tool: string | null | undefined): string | null {
  const code = clean(tool);
  if (!code) return null;
  return Object.hasOwn(ORIGIN_TOOL_LABELS, code) ? ORIGIN_TOOL_LABELS[code] : code;
}

/** `tenantName`: the tenant's own name, which an event of no customer reads as ("or your own organization"). */
export function toAuditRow(ref: auditRow_event$key, tenantName: string | null | undefined): AuditRow {
  const node = readInlineData(auditRowFragment, ref);
  const actorType = knownValue(AuditActorType, node.actorType);
  const device = node.device && { displayName: node.device.displayName, hostname: node.device.hostname };
  return {
    id: node.id,
    eventId: node.eventId,
    occurredAt: node.occurredAt,
    action: node.action,
    actionLabel: clean(node.actionLabel) ?? node.action,
    outcome: knownValue(AuditOutcome, node.outcome),
    outcomeCode: node.outcome,
    actorType,
    actorTypeCode: node.actorType,
    // An actor type this build does not know reads as a person: the name, else the email.
    actor: auditActorDisplay({
      actorType: actorType ?? AuditActorType.USER,
      actorName: node.actorName,
      actorEmail: node.actorEmail,
      onBehalfOfName: node.onBehalfOfName,
      device,
      deviceName: node.deviceName,
    }),
    actorEmail: clean(node.actorEmail),
    device: auditDeviceText({ device, deviceName: node.deviceName, deviceId: node.deviceId }),
    sourceIp: clean(node.sourceIp),
    originTool: originToolLabel(node.originTool),
    correlationId: clean(node.correlationId),
    isChild: clean(node.parentEventId) !== null,
    hasFailures: node.hasFailures,
    target: clean(node.targetName) ?? clean(node.targetId),
    customer: auditCustomerText(node) ?? clean(tenantName),
  };
}

/** What the rows on screen name: an action's, a target type's and a customer's name, for the chips of their ticks. */
export interface AuditRowLabels {
  action: Record<string, string>;
  target: Record<string, string>;
  customer: Record<string, string>;
}

export const NO_ROW_LABELS: AuditRowLabels = { action: {}, target: {}, customer: {} };

/**
 * `known` plus what the rows (`refs`) name that it does not hold yet; `known` itself when they add nothing, so a state update
 * with the answer bails out. The first name seen for a value stays: two rows naming one value differently (a name
 * changed between two events) never flip it back and forth.
 */
export function rememberRowLabels(known: AuditRowLabels, refs: readonly auditRow_event$key[]): AuditRowLabels {
  const add = (into: Record<string, string>, key: string | null | undefined, label: string | null | undefined) => {
    const name = clean(label);
    if (!key || !name || Object.hasOwn(into, key)) return into;
    return { ...into, [key]: name };
  };
  let next = known;
  for (const ref of refs) {
    const node = readInlineData(auditRowFragment, ref);
    const action = add(next.action, node.action, node.actionLabel);
    const target = add(next.target, node.targetType, node.targetTypeLabel);
    const customer = add(next.customer, node.organizationId, clean(node.organization?.name) ?? node.organizationName);
    if (action !== next.action || target !== next.target || customer !== next.customer) {
      next = { action, target, customer };
    }
  }
  return next;
}
