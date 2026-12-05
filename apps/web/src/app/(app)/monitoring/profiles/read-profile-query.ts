import { fetchQuery, type GraphQLTaggedNode } from 'react-relay';
import type { OperationType } from 'relay-runtime';
import { getRelayEnvironment } from '@/lib/relay';
import { sessionInterval, sessionPollMeta, sessionRetry } from '@/lib/session-poll';

const PROFILE_STATUS_REFRESH_MS = 15_000;
const PROFILE_STATUS_RETRIES = 3;
export const profileStatusPoll = {
  retry: sessionRetry(PROFILE_STATUS_RETRIES),
  refetchInterval: sessionInterval(PROFILE_STATUS_REFRESH_MS),
  meta: sessionPollMeta,
};

export async function readProfileQuery<T extends OperationType>(
  query: GraphQLTaggedNode,
  variables: T['variables'],
): Promise<T['response']> {
  const data = await fetchQuery<T>(getRelayEnvironment(), query, variables).toPromise();
  if (!data) throw new Error('No profile data received from the server.');
  return data;
}
