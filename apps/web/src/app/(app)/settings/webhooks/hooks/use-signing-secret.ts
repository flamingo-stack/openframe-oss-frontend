'use client';

import { useEffect, useState } from 'react';
import { fetchQuery, graphql, useRelayEnvironment } from 'react-relay';
import type { useSigningSecretQuery as SecretQueryType } from '@/__generated__/useSigningSecretQuery.graphql';
import { forgetQueriedSecret } from '../utils/forget-secret';
import { webhookRequestErrorMessage } from '../utils/webhook-errors';

const signingSecretQuery = graphql`
  query useSigningSecretQuery($id: ID!) {
    webhookEndpointSecret(id: $id)
  }
`;

type SecretState = { status: 'loading' } | { status: 'read'; secret: string } | { status: 'failed'; message: string };

/**
 * Reads a webhook's signing secret, from the network every time (each read is audited), and keeps it in this
 * component's state alone.
 */
export function useSigningSecret(endpointId: string): { state: SecretState; retry: () => void } {
  const environment = useRelayEnvironment();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<SecretState>({ status: 'loading' });

  useEffect(() => {
    const request = fetchQuery<SecretQueryType>(
      environment,
      signingSecretQuery,
      { id: endpointId },
      { fetchPolicy: 'network-only' },
    ).subscribe({
      next: ({ webhookEndpointSecret }) => {
        forgetQueriedSecret(environment, endpointId);
        setState({ status: 'read', secret: webhookEndpointSecret });
      },
      error: (error: Error) => setState({ status: 'failed', message: webhookRequestErrorMessage(error) }),
    });
    return () => request.unsubscribe();
  }, [environment, endpointId, attempt]);

  const retry = () => {
    setState({ status: 'loading' });
    setAttempt(current => current + 1);
  };
  return { state, retry };
}
