import { formatDate } from '@/lib/format-date';
import { rawIdOfType } from '@/lib/relay-id';
import type {
  MemoryActor,
  MemoryChange,
  MemoryEntry,
  MemoryRevision,
  MemoryScope,
  MemoryScopeKind,
} from '../api/memory-api';

/** The layers a person picks for a fact. Session is the chat's own and is never picked here. */
export const PICKABLE_SCOPES = ['PERSONAL', 'CUSTOMER', 'TENANT'] as const satisfies readonly MemoryScopeKind[];
export type PickableScope = (typeof PICKABLE_SCOPES)[number];

const SCOPE_LABEL: Record<MemoryScopeKind, string> = {
  PERSONAL: 'Personal',
  CUSTOMER: 'Customers',
  TENANT: 'Workspace',
  SESSION: 'This chat',
};

const SCOPE_KINDS: readonly string[] = ['PERSONAL', 'CUSTOMER', 'TENANT', 'SESSION'] satisfies MemoryScopeKind[];

export function isMemoryScopeKind(value: unknown): value is MemoryScopeKind {
  return typeof value === 'string' && SCOPE_KINDS.includes(value);
}

/** Who recalls a fact of each layer, in the words the Edit dialog and the chat's remember approval use. */
export const SCOPE_AUDIENCE: Record<MemoryScopeKind, string> = {
  SESSION: 'Only this chat',
  PERSONAL: 'Only you, in every chat you open',
  CUSTOMER: 'Every technician, in chats about the customers it names',
  TENANT: 'Every technician, in every chat',
};

export function scopeLabel(kind: MemoryScopeKind): string {
  return SCOPE_LABEL[kind];
}

/** The layer cell's first line: the customer's name ("Bayfront Dental +1"), or the layer's. */
export function scopeSubject(scope: MemoryScope, customerNames?: ReadonlyMap<string, string>): string {
  if (scope.kind !== 'CUSTOMER') return SCOPE_LABEL[scope.kind];
  const names = scope.organizationIds
    .map(id => customerNames?.get(rawIdOfType('Organization', id)))
    .filter((name): name is string => !!name);
  const count = scope.organizationIds.length;
  if (names.length) {
    const remaining = count - names.length;
    return remaining ? `${names.join(', ')} +${remaining}` : names.join(', ');
  }
  const name = scope.organizationName ?? (count === 1 ? '1 customer' : `${count} customers`);
  return count > 1 && scope.organizationName ? `${name} +${count - 1}` : name;
}

const SCOPE_REACH: Record<Exclude<MemoryScopeKind, 'CUSTOMER'>, string> = {
  PERSONAL: 'Private to you',
  TENANT: 'Every technician, every chat',
  SESSION: 'This chat only',
};

/** The layer cell's second line: who recalls it. */
export function scopeReach(scope: MemoryScope): string {
  if (scope.kind !== 'CUSTOMER') return SCOPE_REACH[scope.kind];
  return scope.organizationIds.length > 1
    ? `Chats about these ${scope.organizationIds.length} customers`
    : 'Chats about this customer';
}

function actorName(actor: MemoryActor | null | undefined): string {
  if (!actor) return 'Someone';
  if (actor.kind === 'ANALYZER') return 'Mingo';
  return actor.displayName?.trim() || 'A technician';
}

/**
 * Whether the viewer may open the chat a fact came from: their own only, since a colleague's chat stays private and its
 * note shows its text alone. The API names people by Relay id (`User:<id>`, encoded), the session by the raw id.
 */
export function isOwnSourceChat(entry: MemoryEntry, viewerId: string | null): boolean {
  if (!entry.source?.dialogId || !viewerId) return false;
  const writer = entry.author.kind === 'TECHNICIAN' ? entry.author : entry.source.contributor;
  return !!writer?.userId && rawIdOfType('User', writer.userId) === rawIdOfType('User', viewerId);
}

/** Who wrote a fact, and how: "Mingo · after Tomás Reyes's chat", "Dana Ortiz · saved in chat", "added on this page". */
export function sourceLine(entry: MemoryEntry): { who: string; how: string } {
  const { author, source } = entry;
  if (author.kind === 'ANALYZER') {
    const contributor = source?.contributor;
    return {
      who: 'Mingo',
      how: contributor && contributor.kind === 'TECHNICIAN' ? `After ${actorName(contributor)}'s chat` : 'After a chat',
    };
  }
  return { who: actorName(author), how: source?.dialogId ? 'Saved in a chat' : 'Added on this page' };
}

/** The "Last used" cell: what the fact did last, and for a note how long it is kept. */
export function lastUsedLine(entry: MemoryEntry): { primary: string; secondary?: string } {
  if (entry.status === 'FORGOTTEN') {
    return { primary: `Forgotten ${formatDate(entry.updatedAt)}`, secondary: 'True until then' };
  }
  const used = entry.lastRecalledAt ? `Used ${formatDate(entry.lastRecalledAt)}` : 'Not used yet';
  if (entry.kind === 'NOTE' && entry.expiresAt) {
    const label = entry.status === 'EXPIRED' ? 'Expired' : 'Kept until';
    return { primary: used, secondary: `${label} ${formatDate(entry.expiresAt)}` };
  }
  return { primary: used };
}

const CHANGE_LABEL: Record<MemoryChange, string> = {
  CREATED: 'Written',
  UPDATED: 'Wording changed',
  MOVED: 'Moved to another layer',
  PROMOTED: 'Made a rule',
  FORGOTTEN: 'Forgotten',
  RESTORED: 'Restored',
};

/** One history row: "Wording changed · Dana Ortiz". */
export function revisionLine(revision: MemoryRevision): { what: string; who: string } {
  const what =
    revision.change === 'CREATED'
      ? `Written as a ${revision.kind === 'RULE' ? 'rule' : 'note'}`
      : revision.change === 'FORGOTTEN' && revision.validTo
        ? `Forgotten, true until ${formatDate(revision.validTo)}`
        : CHANGE_LABEL[revision.change];
  return { what, who: actorName(revision.actor) };
}

/** A shared fact: writing it changes what every technician's Mingo knows. */
export function isShared(scope: MemoryScope): boolean {
  return scope.kind === 'CUSTOMER' || scope.kind === 'TENANT';
}

/** "Northwind Logistics", "these 2 customers", "the whole workspace": whose Mingo a shared write changes. */
export function sharedAudience(scope: MemoryScope): string {
  if (scope.kind === 'TENANT') return 'the whole workspace';
  if (scope.organizationIds.length > 1) return `these ${scope.organizationIds.length} customers`;
  return scope.organizationName ?? 'this customer';
}
