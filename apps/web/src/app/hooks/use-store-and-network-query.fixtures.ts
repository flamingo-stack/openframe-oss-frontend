/**
 * For a test that stands in for react-relay with a `useLazyLoadQuery` of its own (its tags are no compiled requests and
 * it has no Relay store): `useStoreAndNetworkQuery` reads straight through that stand-in, as the plain
 * `store-and-network` read it wraps. The lost-page reread needs a real store; `dropped-page-lists.test.tsx` covers it.
 *
 *   vi.mock('@/app/hooks/use-store-and-network-query', () => import('@/app/hooks/use-store-and-network-query.fixtures'));
 */

import { type GraphQLTaggedNode, useLazyLoadQuery } from 'react-relay';
import type { OperationType } from 'relay-runtime';
import type { StoreAndNetworkQueryOptions } from './use-store-and-network-query';

export function useStoreAndNetworkQuery<TQuery extends OperationType>(
  query: GraphQLTaggedNode,
  variables: TQuery['variables'],
  options: StoreAndNetworkQueryOptions = {},
): TQuery['response'] {
  return useLazyLoadQuery<TQuery>(query, variables, { fetchPolicy: 'store-and-network', ...options });
}
