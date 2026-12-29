import { expect, it } from 'vitest';
import { asInstant } from '@/lib/graphql-scalars';
import { toGlobalId } from '@/lib/relay-id';
import type { MemoryScopeKind } from '../api/memory-api';
import type { ChatMemoryRule, SessionMemoryEntry } from '../api/memory-chat-api';
import { chatMemorySummary } from './chat-memory-summary';

const createdAt = asInstant('2026-12-23T12:00:00Z');

function rule(id: string, scope: MemoryScopeKind): ChatMemoryRule {
  return {
    entry: {
      id,
      scope: { kind: scope, organizations: [] },
      text: id,
      author: { kind: 'TECHNICIAN', user: null },
      updatedAt: createdAt,
    },
    tokenEstimate: 30,
  };
}

function sessionEntry(id: string, kind: SessionMemoryEntry['kind']): SessionMemoryEntry {
  return { id, kind, currentRevision: { id: 'rev' }, text: id, createdAt, savedCopy: null };
}

it('counts active rules and unique usable Session entries with the reported token estimate', () => {
  const summary = chatMemorySummary({
    version: 1,
    activeRules: [
      rule('session-rule', 'SESSION'),
      rule('personal-rule', 'PERSONAL'),
      rule('customer-rule', 'CUSTOMER'),
      rule('workspace-rule', 'TENANT'),
    ],
    excludedRules: [rule('turned-off', 'SESSION')],
    excludedSessionNoteIds: [toGlobalId('MingoMemoryEntry', 'left-out')],
    sessionEntries: [
      sessionEntry('session-rule', 'RULE'),
      sessionEntry('over-budget', 'RULE'),
      sessionEntry('turned-off', 'RULE'),
      sessionEntry('session-note', 'NOTE'),
      sessionEntry(toGlobalId('MingoMemoryEntry', 'session-note'), 'NOTE'),
      sessionEntry('left-out', 'NOTE'),
    ],
    organizations: [],
    totalEstimatedTokens: 120,
    maxTokens: 2000,
  });

  expect(summary).toBe('2 session · 1 personal · 1 customer · 1 workspace · ~120 rule tokens · 1 turned off');
});

it('labels the estimate as rule tokens when the only item in memory is a note', () => {
  expect(
    chatMemorySummary({
      version: 1,
      activeRules: [],
      excludedRules: [],
      excludedSessionNoteIds: [],
      sessionEntries: [sessionEntry('temporary-note', 'NOTE')],
      organizations: [],
      totalEstimatedTokens: 0,
      maxTokens: 2000,
    }),
  ).toBe('1 session · ~0 rule tokens');
});
