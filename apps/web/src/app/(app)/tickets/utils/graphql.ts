import { graphqlErrorCode } from '@/app/components/shared/stale-cursor-boundary';
import { nameRefusedPermissions } from '@/lib/access';

export interface GraphQlResponse<T> {
  data?: T;
  errors?: Array<{ message: string; extensions?: unknown }>;
}

/**
 * An Error that keeps the code the server refused with (`extensions.code`), and the argument it refused
 * (`extensions.field`) or the permission it wanted (`extensions.permission`) when it names one: a paged list tells a
 * refused cursor (`INVALID_CURSOR`, `isCursorRefusalError`) from a failure worth a retry by it, and an invalid argument
 * from the rest.
 */
function graphQlError(message: string, error: { extensions?: unknown } | undefined): Error {
  const code = graphqlErrorCode(error);
  const field = graphqlErrorExtension(error, 'field');
  const permission = graphqlErrorExtension(error, 'permission');
  return Object.assign(
    new Error(message),
    code ? { code } : {},
    field ? { field } : {},
    permission ? { permission } : {},
  );
}

function graphqlErrorExtension(
  error: { extensions?: unknown } | undefined,
  name: 'field' | 'permission',
): string | undefined {
  const extensions = error?.extensions;
  if (!extensions || typeof extensions !== 'object') return undefined;
  const value = (extensions as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : undefined;
}

interface GraphQlHttpResponse<T> {
  ok: boolean;
  data?: GraphQlResponse<T>;
  error?: string;
  status?: number;
}

export function extractGraphQlData<T>(response: GraphQlHttpResponse<T>): T {
  if (!response.ok) {
    // The status tells a service nobody answered for from one that failed (`mingoSendFailureText`).
    throw Object.assign(
      graphQlError(response.error || `Request failed with status ${response.status}`, response.data?.errors?.[0]),
      { status: response.status },
    );
  }

  const gql = response.data;
  if (gql?.errors && gql.errors.length > 0) {
    // A refused permission check reads as the permission it needed and has the session ask `/me` again, as in Relay.
    nameRefusedPermissions(gql.errors);
    throw graphQlError(gql.errors[0].message || 'GraphQL error occurred', gql.errors[0]);
  }

  if (!gql?.data) {
    throw new Error('No data received from server');
  }

  return gql.data;
}

/**
 * One field of the answer, kept when an error came beside it: only without the field is the error the answer. For a read
 * that shows what it got (the dashboard's figures). A refusal beside it still has the session ask `/me` again.
 */
export function extractGraphQlField<T, K extends keyof T>(response: GraphQlHttpResponse<T>, field: K): T[K] {
  const value = response.ok ? response.data?.data?.[field] : undefined;
  if (value === undefined || value === null) return extractGraphQlData(response)[field];
  nameRefusedPermissions(response.data?.errors);
  return value;
}
