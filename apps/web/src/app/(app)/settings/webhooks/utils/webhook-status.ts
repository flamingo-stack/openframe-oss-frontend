import type { Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ComponentProps } from 'react';
import { formatDateTime } from '@/lib/format-date';
import { formatSeconds } from './format-seconds';
import type { WebhookRow, WebhookState } from './webhook-row';

interface WebhookStatusPresentation {
  label: string;
  variant: NonNullable<ComponentProps<typeof Tag>['variant']>;
}

export const WEBHOOK_STATUS: Record<WebhookState, WebhookStatusPresentation> = {
  active: { label: 'ACTIVE', variant: 'success' },
  failing: { label: 'FAILING', variant: 'warning' },
  turnedOff: { label: 'TURNED OFF', variant: 'error' },
  inactive: { label: 'INACTIVE', variant: 'grey' },
};

export interface WebhookNotice {
  variant: 'warning' | 'error' | 'neutral';
  title: string;
  description: string;
}

/**
 * Why a webhook does not deliver as it should, for its edit form; `null` for one that does.
 * `autoDisableAfterSeconds`: the workspace's own limit, absent until it is read.
 */
export function webhookNotice(webhook: WebhookRow, autoDisableAfterSeconds: number | undefined): WebhookNotice | null {
  const limit = autoDisableAfterSeconds === undefined ? null : formatSeconds(autoDisableAfterSeconds);
  const on = webhook.disabledAt ? ` on ${formatDateTime(webhook.disabledAt)}` : '';
  switch (webhook.state) {
    case 'failing':
      return {
        variant: 'warning',
        title: `Failing since ${formatDateTime(webhook.failingSince)}`,
        description: `Deliveries are retried.${limit ? ` The webhook is turned off after ${limit} of failures.` : ''}`,
      };
    case 'turnedOff':
      return {
        variant: 'error',
        title: `Turned off${on}`,
        description: webhook.gone
          ? 'The address answered 410 Gone, so OpenFrame stopped sending to it. Enable the webhook to try again.'
          : `Deliveries kept failing${limit ? ` for ${limit}` : ''}. Fix the address, then enable the webhook.`,
      };
    case 'inactive':
      return {
        variant: 'neutral',
        title: `Disabled${on}`,
        description: 'It gets no events until you enable it.',
      };
    case 'active':
    default:
      return null;
  }
}
