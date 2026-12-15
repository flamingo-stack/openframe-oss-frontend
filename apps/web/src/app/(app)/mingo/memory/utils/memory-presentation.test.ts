import { describe, expect, it } from 'vitest';
import { asInstant } from '@/lib/graphql-scalars';
import type { MemorySource } from '../api/memory-api';
import { memorySourceDialogId } from './memory-presentation';

const SOURCE: MemorySource = {
  dialog: { id: 'RGlhbG9nOjE', title: 'Chat' },
  quote: null,
  contributor: null,
  recordedAt: asInstant('2026-12-14T12:00:00Z'),
};

describe('the source chat a viewer may open', () => {
  it('uses the dialog ID provided by the server', () => {
    expect(memorySourceDialogId({ source: SOURCE })).toBe(SOURCE.dialog?.id);
  });

  it('omits the link when the server omits the dialog', () => {
    expect(memorySourceDialogId({ source: null })).toBeNull();
    expect(memorySourceDialogId({ source: { ...SOURCE, dialog: null } })).toBeNull();
  });
});
