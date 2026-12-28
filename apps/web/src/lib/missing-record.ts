/**
 * "The record is not there", as the backend says it (RBAC customer scope, CU-17tkuw6b742). A record of a customer the
 * person does not have reads exactly like one that does not exist: `null`, or a not-found code. One answer differs: an
 * argument that names such a customer is refused (`FORBIDDEN`), and with no permission named, because no role would open
 * it. A refusal that names one (`extensions.permission`) is about the role, and stays an access error.
 */

/** Thrown by a read that answered `null` with no error beside it: the record is not there, rather than unread. */
export class MissingRecordError extends Error {
  override name = 'MissingRecordError';
}

/** What of a GraphQL error says why a record did not come. */
interface RefusedField {
  code: unknown;
  permission: unknown;
  /** The path's first step, the answer's own name for the field; undefined when the backend sent no path. */
  root: unknown;
}

function refusedFieldsOf(error: unknown): RefusedField[] {
  // Relay hangs the answer's errors on what it throws (`error.source.errors`); a raw-POST read keeps the code and the
  // permission of the first one on the error itself (`extractGraphQlData`).
  const { source, code, permission } = (error ?? {}) as {
    source?: { errors?: ReadonlyArray<GraphqlErrorEntry | null> };
    code?: unknown;
    permission?: unknown;
  };
  if (!source?.errors) return [{ code, permission, root: undefined }];
  return source.errors.flatMap(entry =>
    entry ? [{ code: entry.extensions?.code, permission: entry.extensions?.permission, root: entry.path?.[0] }] : [],
  );
}

interface GraphqlErrorEntry {
  path?: ReadonlyArray<string | number> | null;
  extensions?: { code?: unknown; permission?: unknown } | null;
}

/** `NOT_FOUND`, `OS_UPDATE_POLICY_NOT_FOUND`, `REMOTE_SESSION_NOT_FOUND`… */
const isNotFoundCode = (code: unknown): boolean => typeof code === 'string' && /(?:^|_)NOT_FOUND$/.test(code);

/**
 * Whether a failed read of one record says the record is not there. `field` is the record's own field in the answer
 * (`scriptSchedule`): a refusal of anything else the same request asked for says nothing about the record.
 *
 * For reads of `/api/graphql` only: the chat service (`/chat/graphql`) names no permission in any refusal.
 */
export function isMissingRecord(error: unknown, field: string | readonly string[]): boolean {
  if (error instanceof MissingRecordError) return true;
  const fields = typeof field === 'string' ? [field] : field;
  return refusedFieldsOf(error)
    .filter(({ root }) => root === undefined || fields.includes(String(root)))
    .some(({ code, permission }) => isNotFoundCode(code) || (code === 'FORBIDDEN' && !permission));
}
