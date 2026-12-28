import { getRelayErrorCodes } from '@/lib/handle-api-error';
import { type AuditEventMissing, auditEventMissing } from '../../audit/lib/audit-event-fields';

/**
 * `auditEvent(id)` reads: the field is nullable, so its error (oss-lib #3358) arrives beside `data: { auditEvent: null
 * }` and Relay does not throw. The queries `@catch` it, and these read what came back.
 */

/** The errors of a caught field, in the shape Relay puts on a thrown read (`error.source.errors`). */
const asReadErrors = (errors: readonly unknown[]) => ({
  source: { errors: errors as ReadonlyArray<{ extensions?: { code?: unknown } } | null> },
});

/** Why the caught `auditEvent` field has no event: archived, unknown, or null for a failed read. */
export function auditEventReadMissing(errors: readonly unknown[]): AuditEventMissing | null {
  return auditEventMissing(getRelayErrorCodes(asReadErrors(errors)));
}

/**
 * A failed `auditEvent` read, thrown to the nearest `ContentErrorBoundary` with its errors on `source`, as Relay
 * throws an answer with no data: the boundary reads both the same way (`getRelayErrorCodes`).
 */
export class AuditEventReadError extends Error {
  readonly source: ReturnType<typeof asReadErrors>['source'];

  constructor(errors: readonly unknown[]) {
    super('The audit event could not be read');
    this.name = 'AuditEventReadError';
    this.source = asReadErrors(errors).source;
  }
}
