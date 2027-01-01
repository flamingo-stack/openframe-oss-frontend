'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback, useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { GET_LOG_DETAILS_QUERY } from '../../logs-page/queries/logs-queries';
import type { LogEntry } from '../../logs-page/types/log.types';

interface LogDetailsResponse {
  // Null when no log matches (a stale or deleted link).
  logDetails: LogEntry | null;
}

interface GraphQlResponse<T> {
  data?: T;
  errors?: Array<{
    message: string;
    extensions?: unknown;
  }>;
}

export function useLogDetails() {
  const { toast } = useToast();
  const [logDetails, setLogDetails] = useState<LogEntry | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // True once a request has answered (with a log, with none, or with an error): until then the page is loading.
  const [hasAnswered, setHasAnswered] = useState(false);

  const fetchLogDetailsById = useCallback(
    async (logId: string, ingestDay: string, toolType: string, eventType: string, timestamp: string) => {
      setIsLoading(true);
      setError(null);

      try {
        // oxlint-disable-next-line eslint-js/no-restricted-syntax -- lint reports the address below; older than the rule, moves to Relay when the feature is reworked
        const response = await apiClient.post<GraphQlResponse<LogDetailsResponse>>('/api/graphql', {
          query: GET_LOG_DETAILS_QUERY,
          variables: {
            logId: logId,
            ingestDay: ingestDay,
            toolType: toolType,
            eventType: eventType,
            timestamp: timestamp,
          },
        });

        if (!response.ok) {
          throw new Error(response.error || `Request failed with status ${response.status}`);
        }

        const graphqlResponse = response.data;

        if (graphqlResponse?.errors && graphqlResponse.errors.length > 0) {
          throw new Error(graphqlResponse.errors[0].message || 'GraphQL error occurred');
        }

        if (!graphqlResponse?.data) {
          throw new Error('No data received from server');
        }

        setLogDetails(graphqlResponse.data.logDetails);
        return graphqlResponse.data.logDetails;
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to fetch log details';
        console.error('Failed to fetch log details:', err);
        setError(errorMessage);

        toast({
          title: 'Error fetching log details',
          description: errorMessage,
          variant: 'destructive',
        });

        throw err;
      } finally {
        setIsLoading(false);
        setHasAnswered(true);
      }
    },
    [toast],
  );

  const clearLogDetails = useCallback(() => {
    setLogDetails(null);
    setError(null);
    setHasAnswered(false);
  }, []);

  return {
    logDetails,
    isLoading,
    hasAnswered,
    error,
    fetchLogDetailsById,
    clearLogDetails,
  };
}
