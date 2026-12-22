'use client';

import { use } from 'react';
import { type GraphQLTaggedNode, useLazyLoadQuery, useRelayEnvironment } from 'react-relay';
import { createOperationDescriptor, getRequest, type IEnvironment, type OperationType } from 'relay-runtime';

/** A read asked again because the store had lost its answer: under which attempt, and whether that one answered. */
interface Reread {
  attempt: number;
  answered: boolean;
}

/**
 * The rereads per environment, keyed by the operation (its query and variables) and the caller's `fetchKey`. Kept
 * outside React because the mount that finds the page missing never commits: it suspends, and its state and refs go
 * with it. The next mount of the same page reads under the attempt that has the answer.
 */
const rereadsByEnvironment = new WeakMap<IEnvironment, Map<string, Reread>>();

function rereadsOf(environment: IEnvironment): Map<string, Reread> {
  let rereads = rereadsByEnvironment.get(environment);
  if (!rereads) {
    rereads = new Map();
    rereadsByEnvironment.set(environment, rereads);
  }
  return rereads;
}

/**
 * `useLazyLoadQuery` with `store-and-network`: the stored answer is drawn at once and read again behind it. Unlike the
 * plain call, it never hands back a page the store has lost.
 *
 * That case is react-relay's (20.1.1, `QueryResource`): when the background read answers after the component that
 * asked for it unmounted, its answer is kept in a cache entry that nothing retains. The store's garbage collection
 * then drops the page, and the next mount with the same variables and `fetchKey` takes that entry as it is, without
 * checking the store, so no request goes out and the root field reads `undefined` (CU-17tkuw6h6m8: a customer's
 * Devices tab shown again after a few pages threw on `data.devices`).
 *
 * A root field the query selects reads `undefined` only when the store does not have it (an answered `null` reads
 * `null`). Then this asks again once under a new `fetchKey`, a new cache entry: Relay checks the store, fetches and
 * suspends, as on a first visit. Still missing after that read, it throws, and the reader's error boundary shows the
 * failure with its Retry. A read that answered and was lost again later is asked again too.
 */
export function useStoreAndNetworkQuery<TQuery extends OperationType>(
  query: GraphQLTaggedNode,
  variables: TQuery['variables'],
  options: { fetchKey?: string | number } = {},
): TQuery['response'] {
  // Not compiled: the attempt is read from the registry above, which changes between renders without a React update.
  // Memoized on its inputs, the read would keep the old attempt and the hook would ask for the lost page forever.
  'use no memo';
  const environment = useRelayEnvironment();
  const operation = createOperationDescriptor(getRequest(query), variables);
  const key = `${operation.request.identifier}@${options.fetchKey ?? ''}`;
  const rereads = rereadsOf(environment);
  const reread = rereads.get(key);
  const fetchKey = reread ? `${options.fetchKey ?? ''}~${reread.attempt}` : options.fetchKey;

  const data = useLazyLoadQuery<TQuery>(query, variables, { fetchPolicy: 'store-and-network', fetchKey });

  const lost = Object.entries(data as object).find(([, value]) => value === undefined)?.[0];
  if (lost === undefined) {
    if (reread && !reread.answered) rereads.set(key, { attempt: reread.attempt, answered: true });
    return data;
  }
  if (reread && !reread.answered) {
    throw new Error(`Relay: ${operation.request.node.params.name} has no ${lost} after it was read again`);
  }
  rereads.set(key, { attempt: (reread?.attempt ?? 0) + 1, answered: false });
  // Suspends until the next render, which reads under the new attempt (and suspends again on its request).
  use(Promise.resolve());
  return data;
}
