import { describe, expect, it } from 'vitest';
import { queryState } from './query-state';

/** A settled react-query result as `queryState` reads it: `isError` with or without the last data it held. */
const settled = ({ data, error }: { data?: unknown; error?: { message?: string } }) => ({
  isPending: data === undefined && error === undefined,
  isPaused: false,
  isError: error !== undefined,
  data,
  error: error ?? null,
});

describe('queryState when a read fails', () => {
  it('is an error when there is no data to show', () => {
    expect(queryState(settled({ error: new Error('Failed to fetch') }))).toMatchObject({
      error: 'Failed to fetch',
      refreshError: null,
      hasData: false,
    });
  });

  it('is a refresh error, not an error, while earlier data is still on screen', () => {
    expect(queryState(settled({ data: { id: 'd-1' }, error: new Error('Internal Server Error') }))).toMatchObject({
      error: null,
      refreshError: 'Internal Server Error',
      hasData: true,
    });
  });

  it('says "Request failed" for an error with no message, with or without data', () => {
    expect(queryState(settled({ error: { message: '' } })).error).toBe('Request failed');
    expect(queryState(settled({ data: [], error: {} })).refreshError).toBe('Request failed');
  });

  it('reports neither once a read works, nor while the first one is in flight', () => {
    expect(queryState(settled({ data: [] }))).toMatchObject({ error: null, refreshError: null });
    expect(queryState(settled({}))).toMatchObject({ error: null, refreshError: null });
  });
});
