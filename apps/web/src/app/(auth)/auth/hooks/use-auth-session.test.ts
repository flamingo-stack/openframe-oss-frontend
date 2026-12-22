import { describe, expect, it, vi } from 'vitest';
import { AUTH_UNAVAILABLE_MESSAGE } from '@/lib/api-client';
import {
  AuthUnavailableError,
  authSessionQueryKey,
  backendRunsRoles,
  recheckAccessAfterRefusal,
  shouldRetryAuthSession,
} from './use-auth-session';

/**
 * The session query's retry policy is what stood between one failed refresh and
 * a storm: every `/me` retry was another 401, and every 401 another refresh
 * cycle. These pin which failures `/me` retries on its own and which it leaves
 * to the `refetchInterval` backoff.
 */
describe('shouldRetryAuthSession', () => {
  it('keeps the two quick retries for an ordinary transient failure', () => {
    const error = new Error('Auth check failed with status 500');
    expect(shouldRetryAuthSession(0, error)).toBe(true);
    expect(shouldRetryAuthSession(1, error)).toBe(true);
    expect(shouldRetryAuthSession(2, error)).toBe(false);
  });

  it('never retries a failure that is the refresh itself — the refresh manager already made its attempts', () => {
    const error = new AuthUnavailableError();
    expect(shouldRetryAuthSession(0, error)).toBe(false);
  });

  it('names the failure after the API client answer it stands for', () => {
    const error = new AuthUnavailableError();
    expect(error.message).toBe(AUTH_UNAVAILABLE_MESSAGE);
    expect(error.name).toBe('AuthUnavailableError');
    expect(error).toBeInstanceOf(Error);
  });
});

/**
 * RBAC (CU-17tkuw6b73x): only a 401 from `/me` signs the person out. A 403 is a refusal and a 503 a lookup that failed:
 * both keep the session, as any transient failure does. A refused request elsewhere asks `/me` again, at most once
 * per gap however many readers listen.
 */
describe('recheckAccessAfterRefusal', () => {
  it('asks /me again at most once per gap', () => {
    const invalidateQueries = vi.fn();
    const queryClient = { invalidateQueries } as unknown as Parameters<typeof recheckAccessAfterRefusal>[0];
    recheckAccessAfterRefusal(queryClient, 1_000_000);
    recheckAccessAfterRefusal(queryClient, 1_000_000 + 4_999);
    expect(invalidateQueries).toHaveBeenCalledExactlyOnceWith({ queryKey: authSessionQueryKey });
    recheckAccessAfterRefusal(queryClient, 1_000_000 + 5_000);
    expect(invalidateQueries).toHaveBeenCalledTimes(2);
  });
});

describe('backendRunsRoles', () => {
  it('is on only when /me says so; a backend from before RBAC sends no features', () => {
    expect(backendRunsRoles({ authenticated: true, features: { roles: true } })).toBe(true);
    expect(backendRunsRoles({ authenticated: true, features: { roles: false } })).toBe(false);
    expect(backendRunsRoles({ authenticated: true })).toBe(false);
    expect(backendRunsRoles(null)).toBe(false);
  });
});
