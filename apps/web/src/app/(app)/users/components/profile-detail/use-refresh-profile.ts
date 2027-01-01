/* oxlint-disable relay/must-colocate-fragment-spreads -- It refreshes the page, so it fetches the page's own fragment:
 * whatever the page reads, and nothing else. */
'use client';

import { fetchQuery, graphql, useRelayEnvironment } from 'react-relay';
import type { useRefreshProfileQuery as RefreshProfileQueryType } from '@/__generated__/useRefreshProfileQuery.graphql';

/** The user page's profile, read again: what another technician decided shows on the page as it is now. */
const refreshProfileQuery = graphql`
  query useRefreshProfileQuery($id: ID!) {
    profile(id: $id) {
      ...profilePage_profile
    }
  }
`;

/**
 * Reads the person again after a decision was refused because the profile changed under it (CONTRACT.md 0.12 §4: a
 * link someone else unlinked, a mark someone else set). The answer lands in the store, so the page redraws from it; a
 * failed read leaves the page as it was.
 */
export function useRefreshProfile(): (profileId: string) => void {
  const environment = useRelayEnvironment();
  return profileId => {
    fetchQuery<RefreshProfileQueryType>(
      environment,
      refreshProfileQuery,
      { id: profileId },
      { fetchPolicy: 'network-only' },
    ).subscribe({ error: () => {} });
  };
}
