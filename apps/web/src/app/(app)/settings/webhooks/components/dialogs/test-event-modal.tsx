'use client';

import {
  Button,
  ModalV2Title,
  StatusLine,
  type StatusLineTone,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect } from 'react';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { formatCount } from '@/lib/format-number';
import { type TestEventState, useTestEvent } from '../../hooks/use-test-event';
import type { DeliveryFacts } from '../../utils/webhook-dialog';
import type { WebhookRow } from '../../utils/webhook-row';

interface TestEventModalProps {
  webhook: WebhookRow;
  delivery: DeliveryFacts;
  onClose: () => void;
}

/** Send Test Event: a `webhook.test` event to one webhook, and what the address answered. */
export function TestEventModal({ webhook, delivery, onClose }: TestEventModalProps) {
  const { toast } = useToast();
  const { state, send } = useTestEvent(webhook.id, delivery.timeoutSeconds);
  const busy = state.status === 'sending' || state.status === 'waiting';
  const refusal = state.status === 'refused' ? state.message : null;
  const result = resultLine(state);

  useEffect(() => {
    if (refusal) toast({ title: 'Could not send the test event', description: refusal, variant: 'destructive' });
  }, [refusal, toast]);

  return (
    <SimpleModal
      isOpen
      onClose={onClose}
      className="max-w-2xl"
      header={
        <>
          <ModalV2Title>Send Test Event</ModalV2Title>
          <p className="mt-[var(--spacing-system-xxs)] break-all text-ods-text-secondary text-h6">{webhook.name}</p>
        </>
      }
      contentClassName="flex flex-col gap-[var(--spacing-system-mf)]"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button type="button" onClick={send} loading={busy} disabled={busy || !delivery.enabled}>
            {state.status === 'idle' ? 'Send Test Event' : 'Send Again'}
          </Button>
        </>
      }
    >
      <p className="text-ods-text-primary text-h4">
        OpenFrame sends a <code className="text-code">webhook.test</code> event to{' '}
        <span className="break-all">{webhook.url}</span> and shows what it answers.
      </p>
      {!delivery.enabled && (
        <AttentionAlert
          variant="warning"
          title="Delivery is turned off"
          description="Every event waits, test events too. Turn it on in Delivery Settings first."
        />
      )}
      {/* Mounted before the result: a live region announces only what arrives in it. */}
      <div role="status" className="flex flex-col gap-[var(--spacing-system-xxs)]">
        {result && <StatusLine tone={result.tone} label={result.label} />}
        {result?.detail && <p className="break-words text-ods-text-secondary text-h6">{result.detail}</p>}
      </div>
    </SimpleModal>
  );
}

function resultLine(state: TestEventState): { tone: StatusLineTone; label: string; detail?: string } | null {
  switch (state.status) {
    case 'sending':
      return { tone: 'working', label: 'Sending' };
    case 'waiting':
      return { tone: 'working', label: 'Waiting for the answer' };
    case 'noAnswer':
      return {
        tone: 'waiting',
        label: 'No answer yet',
        detail: 'OpenFrame keeps trying on the retry schedule. The last delivery in the list shows how it ended.',
      };
    case 'answered': {
      const took = state.durationMs === null ? '' : ` in ${formatCount(state.durationMs)} ms`;
      const label = state.statusCode === null ? `No response${took}` : `Answered ${state.statusCode}${took}`;
      return { tone: state.delivered ? 'success' : 'error', label, detail: state.error ?? undefined };
    }
    case 'idle':
    case 'refused':
    default:
      return null;
  }
}
