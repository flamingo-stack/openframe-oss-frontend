'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '@/lib/api-client';

export function useRegistrationSecret() {
  const { toast } = useToast();
  const [initialKey, setInitialKey] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchActiveSecret = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await apiClient.get<{ key?: string }>('/api/agent/registration-secret/active', { signal });
        if (signal?.aborted) return;
        if (!response.ok) {
          throw new Error(response.error || `Request failed with status ${response.status}`);
        }
        const key = response.data?.key;
        if (!key) {
          throw new Error('Active registration secret not found in response');
        }
        setInitialKey(key);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to fetch registration secret';
        setError(message);
        toast({
          title: 'Failed to load registration secret',
          description: message,
          variant: 'destructive',
        });
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    // Asked on mount and cancelled with the page: the request waits for `/me` (`lib/session-ready.ts`), and the page of
    // someone who may not add devices is taken away by that same answer (`AreaGate`). Sent anyway, it would be refused
    // and its toast would cover the access message.
    const page = new AbortController();
    /* oxlint-disable-next-line react/set-state-in-effect -- The effect starts a network read, and the state is
     * written by that read's callback. Moving it to react-query is the real fix. */
    void fetchActiveSecret(page.signal);
    return () => page.abort();
  }, [fetchActiveSecret]);

  return {
    initialKey,
    isLoading,
    error,
    refetch: () => fetchActiveSecret(),
  };
}
