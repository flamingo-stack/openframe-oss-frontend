import { graphqlErrorCode } from '@/app/components/shared/stale-cursor-boundary';

export interface GraphQlResponse<T> {
  data?: T;
  errors?: Array<{ message: string; extensions?: unknown }>;
}

/**
 * An Error that keeps the code the server refused with (`extensions.code`), and the argument it refused
 * (`extensions.field`) when it names one: a paged list tells a refused cursor (`INVALID_CURSOR`,
 * `isCursorRefusalError`) from a failure worth a retry by it, and an invalid argument from the rest.
 */
function graphQlError(message: string, error: { extensions?: unknown } | undefined): Error {
  const code = graphqlErrorCode(error);
  const field = graphqlErrorField(error);
  return Object.assign(new Error(message), code ? { code } : {}, field ? { field } : {});
}

function graphqlErrorField(error: { extensions?: unknown } | undefined): string | undefined {
  const extensions = error?.extensions;
  if (!extensions || typeof extensions !== 'object') return undefined;
  const { field } = extensions as { field?: unknown };
  return typeof field === 'string' ? field : undefined;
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
