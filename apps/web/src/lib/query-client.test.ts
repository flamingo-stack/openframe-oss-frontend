import { QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getQueryClient } from './query-client';

/** RBAC (CU-17tkuw6b73x): the app's client asks again after a failure, but not after a refusal. */
describe('the retries of a failed query', () => {
  afterEach(() => getQueryClient().clear());

  /** How often a query that always fails with `error` is asked before it settles as an error. */
  async function askedWith(error: Error) {
    const queryFn = vi.fn(() => Promise.reject(error));
    // No wait between the retries; how many there are is the client's own default.
    const observer = new QueryObserver(getQueryClient(), { queryKey: ['failing'], queryFn, retryDelay: 0 });
    const unsubscribe = observer.subscribe(() => undefined);
    await vi.waitFor(() => expect(observer.getCurrentResult().isError).toBe(true));
    unsubscribe();
    return queryFn.mock.calls.length;
  }

  it('asks a refused query once', async () => {
    expect(await askedWith(Object.assign(new Error('Access denied'), { code: 'FORBIDDEN' }))).toBe(1);
  });

  it("asks any other failure three more times, React Query's own default", async () => {
    expect(await askedWith(new Error('Request failed with status 500'))).toBe(4);
  });
});
