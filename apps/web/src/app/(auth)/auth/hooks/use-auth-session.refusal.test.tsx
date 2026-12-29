// RBAC (CU-17tkuw6b73x): sign out only on 401. A 403 from `/me` used to resolve the session as signed out; it is a
// refusal now, kept as an error like a 503, so the person stays signed in and `/me` is asked again. One 403 is still
// "not signed in here" (CU-17tkuw6j7ea): the gateway's `TENANT_MISMATCH`, for a browser signed in to another tenant.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noteAccessRefused, onAccessRefused } from '@/lib/access';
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
const profile = vi.hoisted(() => ({ read: vi.fn(), login: vi.fn(), logout: vi.fn(), signedIn: false }));
vi.mock('../stores/auth-store', () => {
  const store = { login: profile.login, logout: profile.logout, setTenantId: vi.fn(), fetchFullProfile: profile.read };
  const useAuthStore = (select: (s: typeof store) => unknown) => select(store);
  useAuthStore.getState = () => ({ isAuthenticated: profile.signedIn });
  return { useAuthStore };
});
const signOut = vi.hoisted(() => ({ force: vi.fn(), clearMingo: vi.fn() }));
vi.mock('@/lib/force-logout', () => ({ forceLogout: signOut.force }));
vi.mock('@/app/(app)/mingo/stores/mingo-context-store', () => ({ clearMingoContext: signOut.clearMingo }));

const TENANT_MISMATCH = { code: 'TENANT_MISMATCH', message: 'Token does not belong to the requested tenant' };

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
  profile.logout.mockReset();
  profile.signedIn = false;
  signOut.force.mockReset();
  signOut.clearMingo.mockReset();
});

describe('useAuthSession and a refused /me', () => {
  it('signs out on a 401: the session resolves as no user', async () => {
    await renderWith(401);
    expect(session?.isReady).toBe(true);
    expect(session?.isAuthenticated).toBe(false);
    expect(session?.isError).toBe(false);
  });

  it.each([
    ['a 403 for a missing permission', 403, { code: 'FORBIDDEN', permission: 'DEVICES_VIEW' }],
    ['a 403 with no code', 403, undefined],
    ['a 503', 503, undefined],
  ])('keeps the session undecided on %s, never signed out', async (_answer, status, data) => {
    profile.signedIn = true;
    await renderWith(status, data);
    expect(session?.isError).toBe(true);
    expect(session?.isReady).toBe(false);
    expect(profile.logout).not.toHaveBeenCalled();
    expect(signOut.clearMingo).not.toHaveBeenCalled();
  });

  it("resolves as no user, on the first answer, when the browser holds another tenant's session", async () => {
    await renderWith(403, TENANT_MISMATCH);
    expect(session?.isReady).toBe(true);
    expect(session?.isAuthenticated).toBe(false);
    expect(session?.isError).toBe(false);
    expect(api.me).toHaveBeenCalledOnce();
    // That session is alive and somebody else's to end.
    expect(signOut.force).not.toHaveBeenCalled();
  });

  it("signs an open tab out of its own tenant only, once a refused request says the session is another tenant's", async () => {
    await renderWith(200, { authenticated: true, user: { id: 'u1' } });
    expect(session?.isAuthenticated).toBe(true);

    profile.signedIn = true;
    api.me.mockResolvedValue({ ok: false, status: 403, data: TENANT_MISMATCH, error: TENANT_MISMATCH.message });
    await act(async () => {
      noteAccessRefused(null);
      await vi.waitFor(() => expect(session?.isAuthenticated).toBe(false));
    });

    expect(session?.isReady).toBe(true);
    expect(profile.logout).toHaveBeenCalled();
    // The names Mingo kept of this tenant's devices, tickets and customers do not wait for the next person.
    expect(signOut.clearMingo).toHaveBeenCalled();
    expect(signOut.force).not.toHaveBeenCalled();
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
