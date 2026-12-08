import { AuditActorType, AuditOutcome } from '@/generated/schema-enums';
import { knownValue } from '@/lib/exhaustive-map';
import type { Instant } from '@/lib/graphql-scalars';
import { type AuditActorDisplay, auditActorDisplay } from './audit-actor';

/** The fields of an `AuditEvent` a list row reads (the list query selects them). Enums as the wire types them. */
export interface AuditEventRowFields {
  id: string;
  eventId: string;
  occurredAt: Instant;
  action: string;
  actionLabel: string;
  outcome: string;
  actorType: string;
  actorName?: string | null;
  actorEmail?: string | null;
  onBehalfOfName?: string | null;
  sourceIp?: string | null;
  originTool?: string | null;
  correlationId?: string | null;
  parentEventId?: string | null;
  hasFailures: boolean;
  organizationId?: string | null;
  organization?: { readonly name?: string | null } | null;
  deviceId?: string | null;
  device?: { readonly displayName?: string | null; readonly hostname?: string | null } | null;
  targetType?: string | null;
  targetTypeLabel?: string | null;
  targetId?: string | null;
  targetName?: string | null;
}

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
  /** The device's name as it is now, else its id. */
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
   * The customer as it is now, its id once it no longer exists, or the tenant's own organization for an event of no
   * customer.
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
export function toAuditRow(node: AuditEventRowFields, tenantName: string | null | undefined): AuditRow {
  const actorType = knownValue(AuditActorType, node.actorType);
  const deviceName = clean(node.device?.displayName) ?? clean(node.device?.hostname);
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
      device: node.device,
    }),
    actorEmail: clean(node.actorEmail),
    device: deviceName ?? clean(node.deviceId),
    sourceIp: clean(node.sourceIp),
    originTool: originToolLabel(node.originTool),
    correlationId: clean(node.correlationId),
    isChild: clean(node.parentEventId) !== null,
    hasFailures: node.hasFailures,
    target: clean(node.targetName) ?? clean(node.targetId),
    customer: node.organizationId ? (clean(node.organization?.name) ?? node.organizationId) : clean(tenantName),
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
 * `known` plus what `nodes` name that it does not hold yet; `known` itself when they add nothing, so a state update
 * with the answer bails out. The first name seen for a value stays: two rows naming one value differently (a name
 * changed between two events) never flip it back and forth.
 */
export function rememberRowLabels(known: AuditRowLabels, nodes: readonly AuditEventRowFields[]): AuditRowLabels {
  const add = (into: Record<string, string>, key: string | null | undefined, label: string | null | undefined) => {
    const name = clean(label);
    if (!key || !name || Object.hasOwn(into, key)) return into;
    return { ...into, [key]: name };
  };
  let next = known;
  for (const node of nodes) {
    const action = add(next.action, node.action, node.actionLabel);
    const target = add(next.target, node.targetType, node.targetTypeLabel);
    const customer = add(next.customer, node.organizationId, node.organization?.name);
    if (action !== next.action || target !== next.target || customer !== next.customer) {
      next = { action, target, customer };
    }
  }
  return next;
}
