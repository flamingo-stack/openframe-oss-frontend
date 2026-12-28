import { AuditOutcome } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';

/** One changed field of an event, its values as the Changes table writes them. */
export interface AuditChangeRow {
  field: string;
  before: string;
  after: string;
}

/** What the Changes block says when the event carries no changed field. */
export interface AuditNoChangesNote {
  title: string;
  description: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A stored value as text: "—" for nothing, a string as it is, anything else as compact JSON. */
function valueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return EMPTY_VALUE;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value) ?? EMPTY_VALUE;
}

/** The JSON scalar as an object: the API sends one; a text form (an older encoder) is parsed. */
function asObject(changes: unknown): Record<string, unknown> | null {
  if (typeof changes === 'string') {
    try {
      return asObject(JSON.parse(changes));
    } catch {
      return null;
    }
  }
  return isRecord(changes) ? changes : null;
}

/**
 * The Changes table: the event's `changes` (`{ field: { before, after } }`, as the backend's `AuditChange` stores
 * them), one row per field in the stored order. A field whose value did not move is left out (the table lists what
 * changed), and an entry that is not a before/after pair is read as its new value.
 */
export function auditChangeRows(changes: unknown): AuditChangeRow[] {
  const object = asObject(changes);
  if (!object) return [];
  return Object.entries(object).flatMap(([field, change]) => {
    const pair = isRecord(change) && ('before' in change || 'after' in change);
    const before = pair ? change.before : undefined;
    const after = pair ? change.after : change;
    if (JSON.stringify(before ?? null) === JSON.stringify(after ?? null)) return [];
    return [{ field, before: valueText(before), after: valueText(after) }];
  });
}

/** The last segment of an action's code: `ticket.create` → `create`. */
const actionVerb = (action: string): string => action.slice(action.lastIndexOf('.') + 1);

/**
 * Why there is nothing in the Changes table (brief 5.3: a create, a delete, a refused or failed action, or one that
 * changed nothing each say why). A refusal or a failure comes first: a failed create created nothing.
 */
export function auditNoChangesNote(event: { action: string; outcome: string }): AuditNoChangesNote {
  const title = 'No changes';
  if (event.outcome === AuditOutcome.REFUSED) {
    return { title, description: 'The action was refused, so nothing was changed.' };
  }
  if (event.outcome === AuditOutcome.FAILURE) {
    return { title, description: 'The action failed, so no change was recorded.' };
  }
  switch (actionVerb(event.action)) {
    case 'create':
      return { title, description: 'A create carries no changes: its values are in the record itself.' };
    case 'delete':
      return { title, description: 'A delete carries no changes: its values are in the record itself.' };
    default:
      return { title, description: 'No field changes are recorded for this action.' };
  }
}
