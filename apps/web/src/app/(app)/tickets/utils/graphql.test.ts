import { describe, expect, it, vi } from 'vitest';
import { onAccessRefused } from '@/lib/access';
import { extractGraphQlData } from './graphql';

function refusal(extensions: unknown) {
  try {
    extractGraphQlData({ ok: true, data: { errors: [{ message: 'Refused', extensions }] } });
  } catch (error) {
    return error as Error & { code?: unknown; field?: unknown; permission?: unknown };
  }
  throw new Error('expected a refusal');
}

describe('extractGraphQlData', () => {
  it('keeps the code and the refused argument of a GraphQL error', () => {
    const error = refusal({ code: 'MEMORY_INVALID_INPUT', field: 'search' });
    expect(error.message).toBe('Refused');
    expect(error.code).toBe('MEMORY_INVALID_INPUT');
    expect(error.field).toBe('search');
  });

  it('says which permission a refusal needed, and keeps it', () => {
    const error = refusal({ code: 'FORBIDDEN', permission: 'MINGO_VIEW' });
    expect(error.message).toBe('You need View on Mingo to do this. Ask your administrator for access.');
    expect(error.code).toBe('FORBIDDEN');
    expect(error.permission).toBe('MINGO_VIEW');
  });

  it.each([
    { extensions: { code: 'FORBIDDEN', permission: 'MINGO_VIEW' }, told: [['MINGO_VIEW']] },
    { extensions: { code: 'FORBIDDEN' }, told: [[null]] },
    { extensions: { code: 'INTERNAL_ERROR' }, told: [] },
  ])('has the session ask for the access again only after a refusal: $extensions', ({ extensions, told }) => {
    const listener = vi.fn();
    const stop = onAccessRefused(listener);
    refusal(extensions);
    stop();
    expect(listener.mock.calls).toEqual(told);
  });

  it('adds none of them when the error carries none', () => {
    const error = refusal(undefined);
    expect('code' in error).toBe(false);
    expect('field' in error).toBe(false);
    expect('permission' in error).toBe(false);
  });
});
