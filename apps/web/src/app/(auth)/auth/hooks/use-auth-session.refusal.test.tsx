// RBAC (CU-17tkuw6b73x): sign out only on 401. A 403 from `/me` used to resolve the session as signed out; it is a
// refusal now, kept as an error like a 503, so the person stays signed in and `/me` is asked again.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onAccessRefused } from '@/lib/access';
import { useAuthSession } from './use-auth-session';

const api = vi.hoisted(() => ({ me: vi.fn() }));
vi.mock('@/lib/api-client', () => ({
  apiClient: { me: api.me },
  AUTH_UNAVAILABLE_MESSAGE: 'Authentication temporarily unavailable',
}));
vi.mock('@/lib/access', async importOriginal => {
  const actual = await importOriginal<{ onAccessRefused: typeof onAccessRefused }>();
  return { ...actual, onAccessRefused: vi.fn(actual.onAccessRefused) };
});
const profile = vi.hoisted(() => ({ read: vi.fn(), login: vi.fn() }));
vi.mock('../stores/auth-store', () => {
  const store = { login: profile.login, logout: vi.fn(), setTenantId: vi.fn(), fetchFullProfile: profile.read };
  const useAuthStore = (select: (s: typeof store) => unknown) => select(store);
  useAuthStore.getState = () => ({ isAuthenticated: false });
  return { useAuthStore };
});

let session: ReturnType<typeof useAuthSession> | undefined;
const seeSession = (seen: ReturnType<typeof useAuthSession>) => {
  session = seen;
};
function Probe({ onRender }: { onRender: typeof seeSession }) {
  onRender(useAuthSession());
  return null;
}

let root: Root;
let queryClient: QueryClient;

async function renderWith(status: number, data?: unknown) {
  api.me.mockResolvedValue({ ok: status === 200, status, data, error: status === 200 ? undefined : 'Refused' });
  queryClient = new QueryClient();
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <Probe onRender={seeSession} />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    // The hook keeps its two quick retries, a second apart, before a failure is an error.
    await vi.waitFor(() => expect(session?.isError || session?.isReady).toBe(true), { timeout: 5_000 });
  });
}

beforeEach(() => {
  session = undefined;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  queryClient.clear();
  api.me.mockReset();
  profile.read.mockReset();
  profile.login.mockReset();
});

describe('useAuthSession and a refused /me', () => {
  it('signs out on a 401: the session resolves as no user', async () => {
    await renderWith(401);
    expect(session?.isReady).toBe(true);
    expect(session?.isAuthenticated).toBe(false);
    expect(session?.isError).toBe(false);
  });

  it.each([403, 503])('keeps the session undecided on a %i, never signed out', async status => {
    await renderWith(status);
    expect(session?.isError).toBe(true);
    expect(session?.isReady).toBe(false);
  });

  it('hands the access keys of /me to the gates', async () => {
    const me = { authenticated: true, user: { id: 'u1' }, permissions: ['DEVICES_VIEW'], features: { roles: true } };
    await renderWith(200, me);
    expect(session?.me).toEqual(me);
  });

  it('reads the own profile only where the backend allows it', async () => {
    const me = { authenticated: true, user: { id: 'u1' }, features: { roles: true } };
    await renderWith(200, { ...me, permissions: ['DEVICES_VIEW'] });
    expect(profile.read).not.toHaveBeenCalled();
  });

  // What names the person while their own profile may not be read. The role goes away again with the feature.
  it.each([
    ['the role they hold', { role: { id: 'r1', name: 'Service desk', builtIn: false }, features: { roles: true } }],
    ['No role', { role: null, features: { roles: true } }],
    [null, { role: { id: 'r1', name: 'Service desk', builtIn: false }, features: { roles: false } }],
    [null, {}],
  ])('keeps the name of /me and %s', async (roleName, access) => {
    const user = { id: 'u1', email: 'ann@acme.test', displayName: 'Ann Lee' };
    await renderWith(200, { authenticated: true, user, ...access });
    const expected = roleName === 'the role they hold' ? 'Service desk' : roleName;
    expect(profile.login).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'Ann Lee', roleName: expected }));
  });

  it('reads the own profile again when a page with a session reader of its own opens, as Settings does', async () => {
    const me = { authenticated: true, user: { id: 'u1' }, features: { roles: true } };
    await renderWith(200, { ...me, permissions: ['USERS_AND_ROLES_VIEW'] });
    profile.read.mockClear();
    const page = createRoot(document.createElement('div'));
    await act(async () => {
      page.render(
        <QueryClientProvider client={queryClient}>
          <Probe onRender={seeSession} />
        </QueryClientProvider>,
      );
    });
    expect(profile.read).toHaveBeenCalled();
    act(() => page.unmount());
  });

  it('answers a refusal once, however many readers are mounted', async () => {
    vi.mocked(onAccessRefused).mockClear();
    queryClient = new QueryClient();
    api.me.mockResolvedValue({ ok: true, status: 200, data: { authenticated: true, user: { id: 'u1' } } });
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <Probe onRender={seeSession} />
          <Probe onRender={seeSession} />
          <Probe onRender={seeSession} />
        </QueryClientProvider>,
      );
    });
    expect(onAccessRefused).toHaveBeenCalledOnce();
  });
});
