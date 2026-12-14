import { describe, expect, it } from 'vitest';
import { asInstant } from '@/lib/graphql-scalars';
import { toGlobalId } from '@/lib/relay-id';
import type { MemoryActor, MemoryEntry, MemorySource } from '../api/memory-api';
import { isOwnSourceChat } from './memory-presentation';

const VIEWER = 'b3cc8c4e-87f0-4787-a5db-ccc04be57854';
const MINGO: MemoryActor = { kind: 'ANALYZER', userId: null, displayName: 'Mingo' };

function person(userId: string): MemoryActor {
  return { kind: 'TECHNICIAN', userId, displayName: 'Test Owner' };
}

function chat(contributor: MemoryActor | null, dialogId: string | null = 'RGlhbG9nOjE'): MemorySource {
  return { dialogId, title: 'Chat', quote: null, contributor, recordedAt: asInstant('2026-12-14T12:00:00Z') };
}

function entry(author: MemoryActor, source: MemorySource | null): MemoryEntry {
  return { author, source } as MemoryEntry;
}

describe('the source chat a viewer may open', () => {
  it('is a note Mingo wrote after their own chat, though the API names them by Relay id', () => {
    expect(isOwnSourceChat(entry(MINGO, chat(person(toGlobalId('User', VIEWER)))), VIEWER)).toBe(true);
  });

  it("is a rule they saved in a chat, and never a colleague's chat", () => {
    expect(isOwnSourceChat(entry(person(toGlobalId('User', VIEWER)), chat(null)), VIEWER)).toBe(true);
    expect(isOwnSourceChat(entry(person(toGlobalId('User', 'colleague')), chat(null)), VIEWER)).toBe(false);
    expect(isOwnSourceChat(entry(MINGO, chat(person(toGlobalId('User', 'colleague')))), VIEWER)).toBe(false);
  });

  it('is nothing without a chat or a viewer', () => {
    expect(isOwnSourceChat(entry(person(VIEWER), null), VIEWER)).toBe(false);
    expect(isOwnSourceChat(entry(person(VIEWER), chat(null, null)), VIEWER)).toBe(false);
    expect(isOwnSourceChat(entry(person(VIEWER), chat(null)), null)).toBe(false);
  });
});
