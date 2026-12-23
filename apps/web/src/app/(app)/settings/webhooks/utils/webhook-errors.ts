import type { useWebhookFormCreateMutation$data } from '@/__generated__/useWebhookFormCreateMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';

/** One refusal of a webhook mutation that names its field (`userErrors`). */
export type WebhookUserError = useWebhookFormCreateMutation$data['createWebhookEndpoint']['userErrors'][number];

const RETRY = 'Try again in a moment.';

const ERROR_COPY: Record<string, string> = {
  WEBHOOK_NOT_FOUND: 'This webhook no longer exists.',
  WEBHOOK_DELIVERY_OFF: 'Webhook delivery is not available in this environment.',
};

/** What a refusal says: ours where the server's text names an id, its own otherwise. */
export function webhookUserErrorMessage({ code, message }: Pick<WebhookUserError, 'code' | 'message'>): string {
  return ERROR_COPY[code] ?? (message || RETRY);
}

/** What a request that failed as a whole says. */
export function webhookRequestErrorMessage(error: unknown): string {
  return getRelayErrorMessage(error, RETRY);
}
