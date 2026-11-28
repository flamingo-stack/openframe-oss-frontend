import { graphqlErrorCode } from '@/app/components/shared/stale-cursor-boundary';

export interface GraphQlResponse<T> {
  data?: T;
  errors?: Array<{ message: string; extensions?: unknown }>;
}

/**
 * An Error that keeps the code the server refused with (`extensions.code`): a paged list tells a refused cursor
 * (`INVALID_CURSOR`, `isCursorRefusalError`) from a failure worth a retry by it.
 */
function graphQlError(message: string, error: { extensions?: unknown } | undefined): Error {
  const code = graphqlErrorCode(error);
  return code ? Object.assign(new Error(message), { code }) : new Error(message);
}

export function extractGraphQlData<T>(response: {
  ok: boolean;
  data?: GraphQlResponse<T>;
  error?: string;
  status?: number;
}): T {
  if (!response.ok) {
    throw graphQlError(response.error || `Request failed with status ${response.status}`, response.data?.errors?.[0]);
  }

  const gql = response.data;
  if (gql?.errors && gql.errors.length > 0) {
    throw graphQlError(gql.errors[0].message || 'GraphQL error occurred', gql.errors[0]);
  }

  if (!gql?.data) {
    throw new Error('No data received from server');
  }

  return gql.data;
}
