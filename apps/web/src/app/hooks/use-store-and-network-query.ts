'use client';

import { use } from 'react';
import { type GraphQLTaggedNode, useLazyLoadQuery, useRelayEnvironment } from 'react-relay';
import {
  type CacheConfig,
  createOperationDescriptor,
  getRequest,
  type IEnvironment,
  type OperationType,
} from 'relay-runtime';

/** A read asked again because the store had lost its answer: under which attempt, and whether that one answered. */
interface Reread {
  attempt: number;
  answered: boolean;
}

/**
 * The rereads of one environment, keyed by the operation (its query and variables) and the caller's `fetchKey`. Kept
 * outside React because the mount that finds the page missing never commits: it suspends, and its state and refs go
 * with it. The next mount of the same page reads under the attempt that has the answer.
 */
interface Rereads {
  entries: Map<string, Reread>;
  /** The last attempt handed out in this environment: each attempt is a `fetchKey` no read has used before. */
  lastAttempt: number;
}

/**
 * As many as react-relay's `QueryResource` keeps cache entries (its LRU, `CACHE_CAPACITY`). A key goes only after a
 * thousand newer losses, each of which put an entry of its own into that LRU, so the lost entry it was guarding
 * against is gone from Relay's cache by then. A read refreshes its key, as Relay's LRU does on a read.
 */
export const MAX_REREADS = 1000;

const rereadsByEnvironment = new WeakMap<IEnvironment, Rereads>();

function rereadsOf(environment: IEnvironment): Rereads {
  let rereads = rereadsByEnvironment.get(environment);
  if (!rereads) {
    rereads = { entries: new Map(), lastAttempt: 0 };
    rereadsByEnvironment.set(environment, rereads);
  }
  return rereads;
}

/** Puts `key` last (the newest), dropping the oldest keys past `MAX_REREADS`. */
function remember(rereads: Rereads, key: string, reread: Reread) {
  rereads.entries.delete(key);
  rereads.entries.set(key, reread);
  for (const oldest of rereads.entries.keys()) {
    if (rereads.entries.size <= MAX_REREADS) break;
    rereads.entries.delete(oldest);
  }
}

/** What a caller may pass besides the fetch policy, which is always `store-and-network` here. */
export interface StoreAndNetworkQueryOptions {
  fetchKey?: string | number;
  /** Passed to the network as is, e.g. `{ metadata: { skipSubscriptionGate: true } }` (`lib/subscription-gate.ts`). */
  networkCacheConfig?: CacheConfig;
}

/**
 * `useLazyLoadQuery` with `store-and-network`: the stored answer is drawn at once and read again behind it. Unlike the
 * plain call, it never hands back a page the store has lost.
 *
 * That case is react-relay's (20.1.1, `QueryResource`): when the background read answers after the component that
 * asked for it unmounted, its answer is kept in a cache entry that nothing retains. The store's garbage collection
 * then drops the page, and the next mount with the same variables and `fetchKey` takes that entry as it is, without
 * checking the store, so no request goes out and the root field reads `undefined` (CU-17tkuw6h6m8: a customer's
 * Devices tab shown again after a few pages threw on `data.devices`; CU-17tkuw6h7e7: every other list read this way).
 *
 * A root field the query selects reads `undefined` only when the store does not have it (an answered `null` reads
 * `null`). Then this asks again once under a new `fetchKey`, a new cache entry: Relay checks the store, fetches and
 * suspends, as on a first visit. Still missing after that read, it throws, and the reader's error boundary shows the
 * failure with its Retry. A read that answered and was lost again later is asked again too.
 *
 * It sees the root fields only: a list read through `usePaginationFragment` over the root has fragment references
 * there, which never read `undefined`, so such a list is not covered.
 */
export function useStoreAndNetworkQuery<TQuery extends OperationType>(
  query: GraphQLTaggedNode,
  variables: TQuery['variables'],
  options: StoreAndNetworkQueryOptions = {},
): TQuery['response'] {
  // Not compiled: the attempt is read from the registry above, which changes between renders without a React update.
  // Memoized on its inputs, the read would keep the old attempt and the hook would ask for the lost page forever.
  'use no memo';
  const environment = useRelayEnvironment();
  const operation = createOperationDescriptor(getRequest(query), variables);
  const key = `${operation.request.identifier}@${options.fetchKey ?? ''}`;
  const rereads = rereadsOf(environment);
  const reread = rereads.entries.get(key);
  if (reread) remember(rereads, key, reread);
  const fetchKey = reread ? `${options.fetchKey ?? ''}~${reread.attempt}` : options.fetchKey;

  const data = useLazyLoadQuery<TQuery>(query, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey,
    networkCacheConfig: options.networkCacheConfig,
  });

  const lost = Object.entries(data as object).find(([, value]) => value === undefined)?.[0];
  if (lost === undefined) {
    if (reread && !reread.answered) remember(rereads, key, { attempt: reread.attempt, answered: true });
    return data;
  }
  if (reread && !reread.answered) {
    throw new Error(`Relay: ${operation.request.node.params.name} has no ${lost} after it was read again`);
  }
  rereads.lastAttempt += 1;
  remember(rereads, key, { attempt: rereads.lastAttempt, answered: false });
  // Suspends until the next render, which reads under the new attempt (and suspends again on its request).
  use(Promise.resolve());
  return data;
}
