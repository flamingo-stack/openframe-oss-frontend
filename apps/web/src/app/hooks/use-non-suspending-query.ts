'use client';

import { useEffect, useRef, useState } from 'react';
import { fetchQuery, type GraphQLTaggedNode, useLazyLoadQuery, useRelayEnvironment } from 'react-relay';
import { createOperationDescriptor, getRequest, type OperationType } from 'relay-runtime';

/**
 * A read that never suspends and never throws — Relay's recipe for fetching
 * without Suspense: `fetchQuery`, then read the answer `store-only`.
 *
 * For reads a surface cannot put behind a boundary of its own: a picker's options
 * and a "deleted" mark feed lib components that take plain props, from inside
 * board cards, table cells and modals. Until a request's answer lands the previous
 * answer stays on screen; a failed request keeps it too and only ends `isLoading`
 * (the next change of variables, or a `refetch`, asks again).
 *
 * The query declares `$list: Boolean!` and guards its root fields with
 * `@include(if: $list)`: before the first answer it is read with `list: false`,
 * which reads nothing and needs no request. Pass the variables with `list: true`.
 *
 * `network-only` is for a read whose answer is written somewhere, a form seeded
 * from it: every mount asks the server, and a stored answer is not shown first.
 * `store-and-network` asks on every mount too, but shows a stored answer until the
 * new one lands: for a read whose surface comes and goes (a tab), so that coming
 * back to it does not draw it loading again.
 */
export function useNonSuspendingQuery<TQuery extends OperationType>(
  query: GraphQLTaggedNode,
  variables: TQuery['variables'],
  enabled = true,
  fetchPolicy: 'store-or-network' | 'store-and-network' | 'network-only' = 'store-or-network',
) {
  const environment = useRelayEnvironment();
  // A string, not an object: the effect and the answer compare it by value.
  const requestKey = enabled ? JSON.stringify(variables) : null;
  // Already in the store: shown from the first frame, not one frame after the effect finds the same answer.
  const [answeredKey, setAnsweredKey] = useState<string | null>(() =>
    fetchPolicy !== 'network-only' &&
    requestKey !== null &&
    environment.check(createOperationDescriptor(getRequest(query), JSON.parse(requestKey))).status === 'available'
      ? requestKey
      : null,
  );
  const [failedKey, setFailedKey] = useState<string | null>(null);
  // The request the hook is on, for a `refetch` that answers after the variables moved on.
  const latestKey = useRef(requestKey);

  useEffect(() => {
    latestKey.current = requestKey;
    if (requestKey === null) return undefined;
    const operation = createOperationDescriptor(getRequest(query), JSON.parse(requestKey));
    // Held while it is asked for: the answer survives a GC until it is read, and
    // the store records when it was fetched, so it expires like any other query.
    const retained = environment.retain(operation);
    let current = true;
    // Not unsubscribed on cleanup: an identical request in flight is shared, so
    // a remount (or another card asking the same) joins it instead of sending
    // its own. A stale answer is only ignored.
    fetchQuery<TQuery>(environment, query, operation.request.variables, {
      // `fetchQuery` has no `store-and-network`: the stored answer is already shown, so only the network is asked.
      fetchPolicy: fetchPolicy === 'store-or-network' ? 'store-or-network' : 'network-only',
    }).subscribe({
      complete: () => current && setAnsweredKey(requestKey),
      error: () => current && setFailedKey(requestKey),
    });
    return () => {
      current = false;
      retained.dispose();
    };
  }, [environment, query, requestKey, fetchPolicy]);

  const data = useLazyLoadQuery<TQuery>(
    query,
    answeredKey === null ? { ...variables, list: false } : JSON.parse(answeredKey),
    { fetchPolicy: 'store-only' },
  );

  /**
   * Asks again from the network (an auto-refresh tick, a change made elsewhere). Its answer is shown even where the
   * first request failed; one for variables the hook has since moved on from is only stored. Rejects on its error.
   */
  const refetch = (): Promise<void> => {
    const key = requestKey;
    if (key === null) return Promise.resolve();
    return fetchQuery<TQuery>(environment, query, JSON.parse(key), { fetchPolicy: 'network-only' })
      .toPromise()
      .then(() => {
        if (latestKey.current === key) setAnsweredKey(key);
      });
  };

  return {
    data,
    isLoading: requestKey !== null && requestKey !== answeredKey && requestKey !== failedKey,
    refetch,
  };
}
