import { describe, expect, it } from 'vitest';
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

  it('keeps the permission a refusal names', () => {
    const error = refusal({ code: 'FORBIDDEN', permission: 'MINGO_VIEW' });
    expect(error.code).toBe('FORBIDDEN');
    expect(error.permission).toBe('MINGO_VIEW');
  });

  it('adds none of them when the error carries none', () => {
    const error = refusal(undefined);
    expect('code' in error).toBe(false);
    expect('field' in error).toBe(false);
    expect('permission' in error).toBe(false);
  });
});
