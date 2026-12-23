'use client';

import { useEffect, useRef, useState } from 'react';
import { fetchQuery, graphql, useMutation, useRelayEnvironment } from 'react-relay';
import type { useTestEventDeliveryQuery as DeliveryQueryType } from '@/__generated__/useTestEventDeliveryQuery.graphql';
import type { useTestEventLogQuery as LogQueryType } from '@/__generated__/useTestEventLogQuery.graphql';
import type { useTestEventMutation as SendMutationType } from '@/__generated__/useTestEventMutation.graphql';
import { WebhookDeliveryStatus } from '@/generated/schema-enums';
import { sessionPollsAllowed } from '@/lib/session-poll';
import { webhookRequestErrorMessage, webhookUserErrorMessage } from '../utils/webhook-errors';

const sendMutation = graphql`
  mutation useTestEventMutation($endpointId: ID!) {
    sendTestWebhook(endpointId: $endpointId) {
      eventId
      userErrors {
        code
        message
      }
    }
  }
`;

// Without the attempts: they come from the log store, and a poll does not read it.
const deliveryQuery = graphql`
  query useTestEventDeliveryQuery($eventId: ID!) {
    webhookEvent(eventId: $eventId) {
      deliveries {
        endpointId
        status
        attempts
        lastStatusCode
        lastError
      }
    }
  }
`;

const logQuery = graphql`
  query useTestEventLogQuery($eventId: ID!) {
    webhookEvent(eventId: $eventId) {
      attempts {
        endpointId
        attempt
        durationMs
      }
    }
  }
`;

export type TestEventState =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'waiting' }
  | {
      status: 'answered';
      delivered: boolean;
      statusCode: number | null;
      error: string | null;
      durationMs: number | null;
    }
  | { status: 'noAnswer' }
  | { status: 'refused'; message: string };

export const TEST_POLL_MS = 1_000;
export const TEST_SLOW_POLL_MS = 2_500;
/** After this long the answer is not an ordinary one, and it is asked for less often. */
const SLOW_AFTER_MS = 5_000;
/** On top of the workspace's own timeout: the event is queued before it is sent. */
const GRACE_MS = 5_000;
/** The API's default timeout, for a workspace whose own is unknown. */
const DEFAULT_TIMEOUT_SECONDS = 10;

/**
 * Sends a test event and follows its first attempt until the receiver answers, up to the workspace's timeout. The
 * event stays on the retry schedule either way; only the following ends.
 */
export function useTestEvent(endpointId: string, timeoutSeconds: number | undefined) {
  const environment = useRelayEnvironment();
  const [commit] = useMutation<SendMutationType>(sendMutation);
  const [state, setState] = useState<TestEventState>({ status: 'idle' });
  /** Ends the run being followed: the dialog closed, or another test was sent. */
  const stopRef = useRef<() => void>(() => undefined);

  useEffect(() => () => stopRef.current(), []);

  const follow = (eventId: string) => {
    const startedAt = Date.now();
    const giveUpAt = startedAt + (timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS) * 1_000 + GRACE_MS;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    stopRef.current = () => {
      stopped = true;
      clearTimeout(timer);
    };

    const readDuration = (attempt: number) =>
      fetchQuery<LogQueryType>(environment, logQuery, { eventId }, { fetchPolicy: 'network-only' })
        .toPromise()
        .then(
          data =>
            // `null` when the attempt log cannot be read.
            data?.webhookEvent?.attempts?.find(entry => entry.endpointId === endpointId && entry.attempt === attempt)
              ?.durationMs ?? null,
          // The answer is known without it.
          () => null,
        );

    const poll = async () => {
      if (stopped) return;
      if (sessionPollsAllowed()) {
        const data = await fetchQuery<DeliveryQueryType>(
          environment,
          deliveryQuery,
          { eventId },
          { fetchPolicy: 'network-only' },
        )
          .toPromise()
          // One failed read is not the receiver's answer: the next one asks again.
          .catch(() => undefined);
        const delivery = data?.webhookEvent?.deliveries.find(entry => entry.endpointId === endpointId);
        // An attempt is counted when it starts (CLAIMED), and has its answer only once the delivery leaves that state.
        if (delivery && delivery.attempts > 0 && delivery.status !== WebhookDeliveryStatus.CLAIMED) {
          const durationMs = await readDuration(delivery.attempts);
          if (stopped) return;
          setState({
            status: 'answered',
            delivered: delivery.status === WebhookDeliveryStatus.DELIVERED,
            statusCode: delivery.lastStatusCode ?? null,
            error: delivery.lastError ?? null,
            durationMs,
          });
          return;
        }
      }
      if (stopped) return;
      const now = Date.now();
      if (now >= giveUpAt) {
        setState({ status: 'noAnswer' });
        return;
      }
      timer = setTimeout(() => void poll(), now - startedAt < SLOW_AFTER_MS ? TEST_POLL_MS : TEST_SLOW_POLL_MS);
    };

    setState({ status: 'waiting' });
    timer = setTimeout(() => void poll(), TEST_POLL_MS);
  };

  const send = () => {
    stopRef.current();
    let closed = false;
    stopRef.current = () => {
      closed = true;
    };
    setState({ status: 'sending' });
    commit({
      variables: { endpointId },
      onCompleted: ({ sendTestWebhook: { eventId, userErrors } }) => {
        if (closed) return;
        if (eventId) follow(eventId);
        else {
          const message = userErrors.length > 0 ? webhookUserErrorMessage(userErrors[0]) : 'Try again in a moment.';
          setState({ status: 'refused', message });
        }
      },
      onError: error => {
        if (!closed) setState({ status: 'refused', message: webhookRequestErrorMessage(error) });
      },
    });
  };

  return { state, send };
}
