import { graphql, readInlineData } from 'react-relay';
import type { webhookRow_endpoint$key } from '@/__generated__/webhookRow_endpoint.graphql';
import { WebhookDisableReason, WebhookEndpointStatus } from '@/generated/schema-enums';
import { parseInstant } from '@/lib/graphql-scalars';

/** The event type name that receives every type, today's and later ones. */
export const ALL_EVENT_TYPES = '*';

/**
 * - `active`: delivering;
 * - `failing`: deliveries fail and are retried;
 * - `turnedOff`: OpenFrame turned it off (failing for too long, or the address answered 410);
 * - `inactive`: a person disabled it.
 */
export type WebhookState = 'active' | 'failing' | 'turnedOff' | 'inactive';

export interface WebhookRow {
  id: string;
  url: string;
  /** The name a person gave it, or the address's host. */
  name: string;
  eventTypes: readonly string[];
  state: WebhookState;
  /** The address answered 410: the reason it was turned off, when it is not the failures. */
  gone: boolean;
  disabledAt: Date | null;
  failingSince: Date | null;
  lastDelivery: { at: Date; delivered: boolean } | null;
  /** Until then deliveries are signed with the secret before the last regeneration too. */
  previousSecretExpiresAt: Date | null;
}

/** What the list and its dialogs read of a webhook; every mutation answers it, so a row follows its change. */
export const webhookRowFragment = graphql`
  fragment webhookRow_endpoint on WebhookEndpoint @inline {
    id
    url
    description
    eventTypes
    status
    disabledReason
    disabledAt
    failingSince
    lastSuccessAt
    lastFailureAt
    previousSecretExpiresAt
  }
`;

/** The host of a webhook address; the whole text when it is not an address. */
export function webhookHost(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

const instant = (value: string | null | undefined) => (value ? parseInstant(value) : null);

function stateOf(status: string, reason: string | null | undefined, failing: boolean): WebhookState {
  if (status === WebhookEndpointStatus.DISABLED) {
    return reason === WebhookDisableReason.FAILING || reason === WebhookDisableReason.GONE ? 'turnedOff' : 'inactive';
  }
  return failing ? 'failing' : 'active';
}

function lastDeliveryOf(success: Date | null, failure: Date | null): WebhookRow['lastDelivery'] {
  if (success && (!failure || success >= failure)) return { at: success, delivered: true };
  return failure ? { at: failure, delivered: false } : null;
}

export function toWebhookRow(ref: webhookRow_endpoint$key): WebhookRow {
  const endpoint = readInlineData(webhookRowFragment, ref);
  return {
    id: endpoint.id,
    url: endpoint.url,
    name: endpoint.description?.trim() || webhookHost(endpoint.url),
    eventTypes: endpoint.eventTypes,
    state: stateOf(endpoint.status, endpoint.disabledReason, !!endpoint.failingSince),
    gone: endpoint.disabledReason === WebhookDisableReason.GONE,
    disabledAt: instant(endpoint.disabledAt),
    failingSince: instant(endpoint.failingSince),
    lastDelivery: lastDeliveryOf(instant(endpoint.lastSuccessAt), instant(endpoint.lastFailureAt)),
    previousSecretExpiresAt: instant(endpoint.previousSecretExpiresAt),
  };
}
