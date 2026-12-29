import { formatCount } from '@/lib/format-number';
import { type MemoryScopeKind, rawMemoryEntryId } from '../api/memory-api';
import type { ChatMemoryContext } from '../api/memory-chat-api';

const SCOPES = [
  { scope: 'SESSION', label: 'session' },
  { scope: 'PERSONAL', label: 'personal' },
  { scope: 'CUSTOMER', label: 'customer' },
  { scope: 'TENANT', label: 'workspace' },
] as const;

export function excludedSessionNoteIds(context: ChatMemoryContext) {
  return new Set(context.excludedSessionNoteIds.map(rawMemoryEntryId));
}

/** Counts rules selected for the chat and session notes the technician can still use. */
export function chatMemorySummary(
  context: ChatMemoryContext,
  excludedNoteIds = excludedSessionNoteIds(context),
): string {
  const entries = new Map<string, MemoryScopeKind>(
    context.activeRules.map(({ entry }) => [rawMemoryEntryId(entry.id), entry.scope.kind]),
  );
  const noteIds = context.sessionEntries
    .filter(entry => entry.kind === 'NOTE')
    .map(entry => rawMemoryEntryId(entry.id));
  for (const id of noteIds) {
    const isUncountedNote = !excludedNoteIds.has(id) && !entries.has(id);
    if (isUncountedNote) entries.set(id, 'SESSION');
  }

  const counts = new Map<MemoryScopeKind, number>();
  for (const scope of entries.values()) {
    counts.set(scope, (counts.get(scope) ?? 0) + 1);
  }

  const labels = SCOPES.flatMap(({ scope, label }) => {
    const count = counts.get(scope);
    return count ? [`${formatCount(count)} ${label}`] : [];
  });
  if (labels.length === 0) labels.push('0 rules in use');
  labels.push(`~${formatCount(context.totalEstimatedTokens)} rule tokens`);
  if (context.excludedRules.length > 0) labels.push(`${formatCount(context.excludedRules.length)} turned off`);
  return labels.join(' · ');
}
