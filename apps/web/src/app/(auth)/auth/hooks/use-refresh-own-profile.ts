'use client';

import { useEffect } from 'react';
import { useAuthStore } from '../stores';
import { mayReadOwnProfile, useAuthSession } from './use-auth-session';

/** Reads the signed-in person's full profile again when a page that shows it opens, if they may (`mayReadOwnProfile`). */
export function useRefreshOwnProfile(): void {
  const { me } = useAuthSession();
  const fetchFullProfile = useAuthStore(state => state.fetchFullProfile);
  const readable = mayReadOwnProfile(me);

  useEffect(() => {
    if (readable) void fetchFullProfile();
  }, [readable, fetchFullProfile]);
}
