import { formatDate } from '@/lib/format-date';
import { pluralize } from '@/lib/pluralize';
import type {
  MemoryActor,
  MemoryChange,
  MemoryEntry,
  MemoryRevision,
  MemoryScope,
  MemoryScopeKind,
} from '../api/memory-api';

export const MEMORY_SEARCH_MAX_LENGTH = 200;
const MEMORY_INVALID_INPUT = 'MEMORY_INVALID_INPUT';

/** What a Memory list says when the server refused it: the argument it named (`extensions.field`), or a plain retry. */
export function memoryListErrorMessage(error: Error & { code?: unknown; field?: unknown }): string {
  if (error.code !== MEMORY_INVALID_INPUT) return "Couldn't load Memory.";
  return error.field === 'search'
    ? `Search must be ${MEMORY_SEARCH_MAX_LENGTH} characters or fewer.`
    : 'Check your search and filters, then try again.';
}

export function rememberDraftTextError(
  error: (Error & { code?: unknown; field?: unknown }) | null,
): string | undefined {
  if (error?.code === MEMORY_INVALID_INPUT && error.field === 'draft.text') return error.message;
  return undefined;
}

/**
 * Why an approved Remember or Forget did not go through, on its card: the server's own words when it refused the answer
 * (an error with a code: "This rule is too long, shorten it."), a plain retry for anything else (a 502, a timeout, an
 * internal error), never a status line. `reason` stands in for the server's words where the app has better ones.
 */
export function memoryApprovalRefusalText(
  error: Error & { code?: unknown },
  action: 'remember' | 'forget',
  reason = error.message,
): string {
  const lead = action === 'remember' ? 'Not kept.' : 'Nothing was forgotten.';
  const refused = typeof error.code === 'string' && error.code !== 'INTERNAL_ERROR' && error.message.trim() !== '';
  return `${lead} ${refused ? reason : 'Something went wrong. Try again.'}`;
}

/** The layers a person picks for a fact. Session is the chat's own and is never picked here. */
export const PICKABLE_SCOPES = ['PERSONAL', 'CUSTOMER', 'TENANT'] as const satisfies readonly MemoryScopeKind[];
export type PickableScope = (typeof PICKABLE_SCOPES)[number];

const SCOPE_LABEL: Record<MemoryScopeKind, string> = {
  PERSONAL: 'Personal',
  CUSTOMER: 'Customers',
  TENANT: 'Workspace',
  SESSION: 'This chat',
};

export function isMemoryScopeKind(value: unknown): value is MemoryScopeKind {
  return typeof value === 'string' && Object.hasOwn(SCOPE_LABEL, value);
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
export function scopeSubject(scope: MemoryScope): string {
  if (scope.kind !== 'CUSTOMER') return SCOPE_LABEL[scope.kind];
  const [first, ...others] = scope.organizations;
  if (!first) return 'Customers';
  return others.length ? `${first.name} +${others.length}` : first.name;
}

const SCOPE_REACH: Record<Exclude<MemoryScopeKind, 'CUSTOMER'>, string> = {
  PERSONAL: 'Private to you',
  TENANT: 'Every technician, every chat',
  SESSION: 'This chat only',
};

/** The layer cell's second line: who recalls it. */
export function scopeReach(scope: MemoryScope): string {
  if (scope.kind !== 'CUSTOMER') return SCOPE_REACH[scope.kind];
  return scope.organizations.length > 1
    ? `Chats about these ${pluralize(scope.organizations.length, 'customer')}`
    : 'Chats about this customer';
}

export function actorName(actor: MemoryActor | null | undefined): string {
  if (!actor) return 'Someone';
  if (actor.kind === 'ANALYZER') return 'Mingo';
  return [actor.user?.firstName, actor.user?.lastName].filter(Boolean).join(' ').trim() || 'A technician';
}

/** The server includes the dialog only when the viewer may open it. */
export function memorySourceDialogId(entry: Pick<MemoryEntry, 'source'>): string | null {
  return entry.source?.dialog?.id ?? null;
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
  return { who: actorName(author), how: source?.dialog ? 'Saved in a chat' : 'Added on this page' };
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
export function revisionLine(revision: MemoryRevision, previous?: MemoryRevision): { what: string; who: string } {
  const adjacent = previous !== undefined && previous.validTo === revision.validFrom;
  const updateWithoutPriorNote = revision.change === 'UPDATED' && revision.kind === 'NOTE' && !adjacent;
  if (updateWithoutPriorNote) {
    return { what: 'Updated', who: actorName(revision.actor) };
  }
  const isDirectConversion = revision.kind === 'NOTE' && previous?.kind === 'RULE' && adjacent;
  if (isDirectConversion) {
    return { what: 'Made a note', who: actorName(revision.actor) };
  }
  const what =
    revision.change === 'CREATED'
      ? `Written as a ${revision.kind === 'RULE' ? 'rule' : 'note'}`
      : // The row already says when it was forgotten: "true until" only when that is another day.
        revision.change === 'FORGOTTEN' &&
          revision.validTo &&
          formatDate(revision.validTo) !== formatDate(revision.recordedAt)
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
  if (scope.organizations.length > 1) return `these ${pluralize(scope.organizations.length, 'customer')}`;
  return scope.organizations[0]?.name ?? 'this customer';
}

/**
 * "Create knowledge base article" for `createKnowledgeBaseArticle`, "Run script" for `mcp__rmm__run_script`: a tool
 * as words, for a list that has only its name (an approval rule carries no title). The namespace a tool is served
 * under is dropped, and an acronym keeps its capitals.
 */
export function toolNameInWords(name: string): string {
  const bare =
    name
      .split(/__|[.:/]/)
      .filter(Boolean)
      .at(-1) ?? name;
  const words = bare
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map(word => (/^[A-Z0-9]{2,}$/.test(word) ? word : word.toLowerCase()));
  const sentence = words.join(' ');
  return sentence ? sentence.charAt(0).toUpperCase() + sentence.slice(1) : name;
}
