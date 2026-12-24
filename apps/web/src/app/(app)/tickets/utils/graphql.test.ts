import { describe, expect, it, vi } from 'vitest';
import { onAccessRefused } from '@/lib/access';
import { extractGraphQlData, extractGraphQlField } from './graphql';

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

describe('extractGraphQlField', () => {
  const errors = () => [{ message: 'Refused', extensions: { code: 'FORBIDDEN', permission: 'DEVICES_VIEW' } }];

  it('keeps a field that came with an error beside it, and has the session ask for the access again', () => {
    const listener = vi.fn();
    const stop = onAccessRefused(listener);
    expect(extractGraphQlField({ ok: true, data: { data: { count: 0 }, errors: errors() } }, 'count')).toBe(0);
    stop();
    expect(listener.mock.calls).toEqual([['DEVICES_VIEW']]);
  });

  it.each([
    { name: 'without the field', response: { ok: true, data: { data: { count: null }, errors: errors() } } },
    { name: 'from a failed request', response: { ok: false, data: { data: { count: 1 }, errors: errors() } } },
  ])('answers with the error, and its code, $name', ({ response }) => {
    expect(() => extractGraphQlField<{ count: number | null }, 'count'>(response, 'count')).toThrow(
      expect.objectContaining({ code: 'FORBIDDEN' }),
    );
  });

  it('is null when the server says so without an error', () => {
    expect(extractGraphQlField({ ok: true, data: { data: { count: null } } }, 'count')).toBeNull();
  });
});
