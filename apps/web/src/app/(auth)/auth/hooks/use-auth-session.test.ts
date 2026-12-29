import type { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { noteAccessRefused, onAccessRefused } from '@/lib/access';
import { AUTH_UNAVAILABLE_MESSAGE } from '@/lib/api-client';
import {
  AuthUnavailableError,
  authSessionQueryKey,
  backendRunsRoles,
  mayReadOwnProfile,
  recheckAccessAfterRefusal,
  shouldRetryAuthSession,
  watchAccessRefusals,
} from './use-auth-session';

vi.mock('@/lib/access', async importOriginal => {
  const actual = await importOriginal<{ onAccessRefused: typeof onAccessRefused }>();
  return { ...actual, onAccessRefused: vi.fn(actual.onAccessRefused) };
});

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
 * RBAC (CU-17tkuw6b73x): only a 401 from `/me` signs the person out, and the 403 of a browser signed in to another
 * tenant (`isTenantMismatch`). Any other 403 is a refusal and a 503 a lookup that failed: both keep the session, as
 * any transient failure does. A refused request elsewhere asks `/me` again, at most once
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

/** Every reader of the session watches for refusals; they share one subscription per client (CU-17tkuw6b73x). */
describe('watchAccessRefusals', () => {
  it('subscribes once for every reader, and stops with the last one', () => {
    vi.mocked(onAccessRefused).mockClear();
    const invalidateQueries = vi.fn();
    const client = { invalidateQueries } as unknown as QueryClient;
    const releaseFirst = watchAccessRefusals(client);
    const releaseSecond = watchAccessRefusals(client);
    expect(onAccessRefused).toHaveBeenCalledOnce();

    releaseFirst();
    releaseFirst();
    noteAccessRefused('BILLING_VIEW');
    expect(invalidateQueries).toHaveBeenCalledExactlyOnceWith({ queryKey: authSessionQueryKey });

    releaseSecond();
    invalidateQueries.mockClear();
    noteAccessRefused('BILLING_VIEW');
    expect(invalidateQueries).not.toHaveBeenCalled();

    watchAccessRefusals(client)();
    expect(onAccessRefused).toHaveBeenCalledTimes(2);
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

/** One's own full profile is a `User` like any other: with roles on, reading it needs View on Users and roles. */
describe('mayReadOwnProfile', () => {
  const me = (roles: boolean, permissions?: string[]) =>
    ({ authenticated: true, features: { roles }, permissions }) as Parameters<typeof mayReadOwnProfile>[0];

  it('is everyone while the backend runs no roles', () => {
    expect(mayReadOwnProfile(me(false))).toBe(true);
    expect(mayReadOwnProfile({ authenticated: true } as Parameters<typeof mayReadOwnProfile>[0])).toBe(true);
  });

  it('needs View on Users and roles once it runs them', () => {
    expect(mayReadOwnProfile(me(true, ['USERS_AND_ROLES_VIEW']))).toBe(true);
    expect(mayReadOwnProfile(me(true, ['DEVICES_VIEW']))).toBe(false);
    expect(mayReadOwnProfile(me(true))).toBe(false);
  });

  it('is nobody before /me answers', () => {
    expect(mayReadOwnProfile(null)).toBe(false);
    expect(mayReadOwnProfile(undefined)).toBe(false);
  });
});
