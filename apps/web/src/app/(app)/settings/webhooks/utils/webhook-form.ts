import { z } from 'zod';
import { ALL_EVENT_TYPES, webhookHost, type WebhookRow } from './webhook-row';

/** The API's own limits. */
export const WEBHOOK_LIMITS = { url: 2048, name: 500 } as const;

export type EventsMode = 'all' | 'choose';

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** The rules that need no server; which hosts are allowed is the API's to say. */
export const webhookFormSchema = z
  .object({
    url: z
      .string()
      .trim()
      .min(1, 'Enter the address')
      .max(WEBHOOK_LIMITS.url, `The address is longer than ${WEBHOOK_LIMITS.url} characters`)
      .refine(value => value === '' || isHttps(value), 'Enter an address that starts with https://'),
    name: z.string().trim().max(WEBHOOK_LIMITS.name, `The name is longer than ${WEBHOOK_LIMITS.name} characters`),
    eventsMode: z.enum(['all', 'choose']),
    eventTypes: z.array(z.string()),
  })
  .refine(({ eventsMode, eventTypes }) => eventsMode === 'all' || eventTypes.length > 0, {
    path: ['eventTypes'],
    message: 'Choose at least one event',
  });

export type WebhookFormData = z.infer<typeof webhookFormSchema>;

export function webhookFormValues(webhook: WebhookRow | undefined): WebhookFormData {
  if (!webhook) return { url: '', name: '', eventsMode: 'all', eventTypes: [] };
  const all = webhook.eventTypes.includes(ALL_EVENT_TYPES);
  return {
    url: webhook.url,
    name: webhook.name,
    eventsMode: all ? 'all' : 'choose',
    eventTypes: all ? [] : [...webhook.eventTypes],
  };
}

/** An empty name is the address's host, as the field's placeholder says. */
export function toWebhookInput({ url, name, eventsMode, eventTypes }: WebhookFormData) {
  return {
    url,
    description: name || webhookHost(url).slice(0, WEBHOOK_LIMITS.name),
    eventTypes: eventsMode === 'all' ? [ALL_EVENT_TYPES] : eventTypes,
  };
}

/** The form's field for the API's one. */
export const WEBHOOK_FORM_FIELDS: Record<string, 'url' | 'name' | 'eventTypes'> = {
  url: 'url',
  description: 'name',
  eventTypes: 'eventTypes',
};
