import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  refreshTokens: vi.fn(),
  forceLogout: vi.fn(),
  epoch: 1,
  subscriptionGate: () => Promise.resolve(),
}));

vi.mock('./platform', () => ({ isMobileShell: () => true, mobilePlatform: () => 'ios' }));
vi.mock('./client-identity', () => ({
  clientIdentityHeaders: () => ({ 'X-OpenFrame-Client': 'ios/1.0.1 bundle/1.0.100' }),
  clientBundleVersion: () => '1.0.100',
}));
vi.mock('./session-ready', () => ({ waitForSessionReady: () => Promise.resolve() }));
vi.mock('./subscription-gate', () => ({ waitForSubscriptionGate: () => mocks.subscriptionGate() }));
vi.mock('./token-refresh-manager', () => ({ refreshTokens: mocks.refreshTokens }));
vi.mock('./force-logout', () => ({ forceLogout: mocks.forceLogout }));
vi.mock('./token-store', () => ({
  getAccessTokenSync: () => 'token',
  getTokenEpoch: () => mocks.epoch,
  isBearerAuthMode: () => true,
  subscribeToTokenChange: () => () => undefined,
}));
vi.mock('./runtime-config', () => ({
  runtimeEnv: { tenantHostUrl: () => 'https://tenant.example.com', sharedHostUrl: () => '' },
}));

async function loadSessionHealth() {
  return import('./session-health');
}

const UPGRADE_BODY = { code: 'CLIENT_UPGRADE_REQUIRED', minBundleVersion: '1.0.120', storeUrl: 'itms-apps://x' };

// One after the other: two imports racing in a freshly reset registry can each evaluate their own
// copy of `version-check`, and the test would then read a store the client never wrote to.
async function load() {
  vi.resetModules();
  const { apiClient, AUTH_UNAVAILABLE_MESSAGE } = await import('./api-client');
  const versionCheck = await import('./version-check');
  return { apiClient, AUTH_UNAVAILABLE_MESSAGE, versionCheck };
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  mocks.epoch = 1;
  mocks.subscriptionGate = () => Promise.resolve();
  mocks.refreshTokens.mockReset();
  mocks.forceLogout.mockReset();
  fetchMock = vi.fn(() =>
    Promise.resolve(
      new Response(JSON.stringify(UPGRADE_BODY), { status: 426, headers: { 'Content-Type': 'application/json' } }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
});

describe('apiClient on 426', () => {
  it('reports it, flips the update state, and never touches the session', async () => {
    const { apiClient, versionCheck } = await load();
    const response = await apiClient.get('/api/devices');
    expect(response).toMatchObject({ status: 426, ok: false });
    expect(versionCheck.isUpdateRequired()).toBe(true);
    expect(versionCheck.resolveStoreUrl()).toBe('itms-apps://x');
    expect(mocks.refreshTokens).not.toHaveBeenCalled();
    expect(mocks.forceLogout).not.toHaveBeenCalled();
  });

  it('answers every later request locally, so no retry reaches the wire', async () => {
    const { apiClient } = await load();
    await apiClient.get('/api/devices');
    const again = await apiClient.post('/api/graphql', { query: '{ x }' });
    expect(again).toMatchObject({ status: 426, ok: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('apiClient binary responses', () => {
  it('returns problem details when a binary request fails', async () => {
    const { apiClient } = await load();
    const detail = 'The PDF transfer queue is full.';
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ detail }), {
        status: 429,
        headers: { 'Content-Type': 'application/problem+json' },
      }),
    );

    const response = await apiClient.requestBlob('/api/v1/incidents/one/insurance-report/snapshot/download', {
      method: 'POST',
      headers: { Accept: 'application/pdf' },
    });

    expect(response).toMatchObject({ status: 429, ok: false, error: detail });
  });

  it('hands requestBlob the body as a Blob with its headers, and never reads bytes for the other methods', async () => {
    const { apiClient } = await load();
    const pdf = () =>
      new Response('%PDF-fixture', {
        status: 200,
        headers: { 'Content-Type': 'application/pdf', 'X-Incident-Report-Id': 'snapshot' },
      });
    fetchMock.mockImplementation(() => Promise.resolve(pdf()));

    const file = await apiClient.requestBlob('/api/v1/incidents/one/insurance-report', { method: 'GET' });
    expect(file.data).toBeInstanceOf(Blob);
    expect(await file.data?.text()).toBe('%PDF-fixture');
    expect(file.headers?.get('X-Incident-Report-Id')).toBe('snapshot');

    const plain = await apiClient.get('/api/v1/incidents/one/insurance-report');
    expect(plain).toMatchObject({ ok: true, status: 200 });
    expect(plain.data).toBeUndefined();
  });

  it('reads the bytes of a binary request retried after a token refresh', async () => {
    const { apiClient } = await load();
    mocks.refreshTokens.mockResolvedValue('refreshed');
    fetchMock
      .mockResolvedValueOnce(new Response('{}', { status: 401, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(
        new Response('%PDF-fixture', { status: 200, headers: { 'Content-Type': 'application/pdf' } }),
      );

    const file = await apiClient.requestBlob('/api/v1/incidents/one/insurance-report', { method: 'GET' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await file.data?.text()).toBe('%PDF-fixture');
  });
});

describe('apiClient session health', () => {
  const respond =
    (status: number, type = status === 410 ? 'text/html' : 'application/json') =>
    () =>
      Promise.resolve(new Response('{}', { status, headers: { 'Content-Type': type } }));

  it('pauses the session when a 401 survives a successful refresh, and returns the plain 401', async () => {
    const { apiClient } = await load();
    const health = await loadSessionHealth();
    mocks.refreshTokens.mockResolvedValue('refreshed');
    fetchMock.mockImplementation(respond(401));
    const response = await apiClient.get('/api/devices');
    expect(response).toMatchObject({ status: 401, ok: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(health.getSessionHealth()).toBe('paused');
    expect(mocks.forceLogout).not.toHaveBeenCalled();
  });

  it('pauses on a transient refresh and keeps the session', async () => {
    const { apiClient, AUTH_UNAVAILABLE_MESSAGE } = await load();
    const health = await loadSessionHealth();
    mocks.refreshTokens.mockResolvedValue('transient');
    fetchMock.mockImplementation(respond(401));
    // The named answer is what `/me` keys its retry policy on (`use-auth-session.ts`).
    expect(await apiClient.get('/api/devices')).toMatchObject({
      status: 0,
      ok: false,
      error: AUTH_UNAVAILABLE_MESSAGE,
    });
    expect(health.getSessionHealth()).toBe('paused');
    expect(mocks.forceLogout).not.toHaveBeenCalled();
  });

  it('does not pause on a 401 from a request that skips auth', async () => {
    const { apiClient } = await load();
    const health = await loadSessionHealth();
    fetchMock.mockImplementation(respond(401));
    await apiClient.get('/api/login', { skipAuth: true });
    expect(health.getSessionHealth()).toBe('healthy');
  });

  it("does not pause on a tool proxy's own 401, relative or absolute", async () => {
    const { apiClient } = await load();
    const health = await loadSessionHealth();
    mocks.refreshTokens.mockResolvedValue('refreshed');
    fetchMock.mockImplementation(respond(401));
    await apiClient.get('https://tenant.example.com/tools/fleetmdm-server/api/v1/fleet/hosts/1');
    await apiClient.get('/tools/fleetmdm-server/api/v1/fleet/hosts/1');
    expect(health.getSessionHealth()).toBe('healthy');
  });

  it('keeps a rejected pause through unrelated 2xx responses', async () => {
    const { apiClient } = await load();
    const health = await loadSessionHealth();
    mocks.refreshTokens.mockResolvedValue('refreshed');
    fetchMock.mockImplementation(respond(401));
    await apiClient.get('/chat/graphql');
    expect(health.getSessionHealth()).toBe('paused');
    fetchMock.mockImplementation(respond(200));
    await apiClient.get('/api/me');
    expect(health.getSessionHealth()).toBe('paused');
  });

  it('resumes a transient pause on a 2xx', async () => {
    const { apiClient } = await load();
    const health = await loadSessionHealth();
    health.markSessionPaused('transient');
    fetchMock.mockImplementation(respond(200));
    await apiClient.get('/api/devices');
    expect(health.getSessionHealth()).toBe('healthy');
  });

  it('turns a 410 into gone, reports it, and answers every later request locally', async () => {
    const { apiClient } = await load();
    const health = await loadSessionHealth();
    fetchMock.mockImplementation(respond(410));
    expect(await apiClient.get('/api/devices')).toMatchObject({ status: 410, ok: false });
    expect(health.getSessionHealth()).toBe('gone');
    expect(await apiClient.post('/chat/graphql', { query: '{ x }' })).toMatchObject({ status: 410, ok: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mocks.refreshTokens).not.toHaveBeenCalled();
    expect(mocks.forceLogout).not.toHaveBeenCalled();
  });

  it('hands a JSON 410 back unchanged and does not short-circuit afterwards', async () => {
    const { apiClient } = await load();
    const health = await loadSessionHealth();
    fetchMock.mockImplementation(respond(410, 'application/json'));
    expect(await apiClient.get('/api/recordings/1')).toMatchObject({ status: 410, ok: false });
    expect(health.getSessionHealth()).toBe('healthy');
    await apiClient.get('/api/recordings/2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('ignores a 410 from a host that is not the tenant gateway', async () => {
    const { apiClient } = await load();
    const health = await loadSessionHealth();
    fetchMock.mockImplementation(respond(410));
    expect(await apiClient.external('https://hub.example.com/video')).toMatchObject({ status: 410, ok: false });
    expect(health.getSessionHealth()).toBe('healthy');
    await apiClient.external('https://hub.example.com/video');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('counts an absolute URL on the tenant host as the gateway', async () => {
    const { apiClient } = await load();
    const health = await loadSessionHealth();
    fetchMock.mockImplementation(respond(410));
    await apiClient.external('https://tenant.example.com/api/devices');
    expect(health.getSessionHealth()).toBe('gone');
  });
});

describe('apiClient GraphQL path', () => {
  it('follows a graphql-router flag that answers while the request waits on the gates', async () => {
    let openGate = () => {};
    mocks.subscriptionGate = () => new Promise<void>(resolve => (openGate = resolve));
    const { apiClient } = await load();
    const { useFeatureFlagsStore } = await import('@/stores/feature-flags-store');
    fetchMock.mockImplementation(() => Promise.resolve(new Response('{}', { status: 200 })));

    const pending = apiClient.post('/chat/graphql', { query: '{ x }' });
    await Promise.resolve();
    useFeatureFlagsStore.getState().setFlags([{ name: 'graphql-router', enabled: true }]);
    openGate();
    await pending;

    expect(fetchMock).toHaveBeenCalledWith('https://tenant.example.com/api/router/graphql', expect.anything());
  });
});

/**
 * RBAC (CU-17tkuw6b73x): a REST 403 from a permission check names the permission (`permission`), and the message says
 * it; the session asks `/me` again. Never a sign-out here, for another tenant's session either: `/me` decides that.
 */
describe('apiClient on a refused permission check', () => {
  function answer(status: number, body: unknown) {
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })),
    );
  }

  async function loadWithListener() {
    const loaded = await load();
    const access = await import('./access');
    const refused = vi.fn();
    const unsubscribe = access.onAccessRefused(refused);
    return { ...loaded, refused, unsubscribe };
  }

  it('names the permission in the message and reports the refusal, with no sign-out', async () => {
    answer(403, { code: 'FORBIDDEN', message: 'Access denied', timestamp: 1, permission: 'DEVICES_MANAGE' });
    const { apiClient, refused, unsubscribe } = await loadWithListener();
    const response = await apiClient.delete('/api/devices/d1');
    expect(response).toMatchObject({
      status: 403,
      ok: false,
      error: 'You need Manage on Devices to do this. Ask your administrator for access.',
    });
    expect(refused).toHaveBeenCalledExactlyOnceWith('DEVICES_MANAGE');
    expect(mocks.forceLogout).not.toHaveBeenCalled();
    expect(mocks.refreshTokens).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('keeps the message of a refusal that names no permission', async () => {
    answer(403, { code: 'FORBIDDEN', message: 'Access denied', timestamp: 1 });
    const { apiClient, refused, unsubscribe } = await loadWithListener();
    expect(await apiClient.get('/api/devices')).toMatchObject({ status: 403, error: 'Access denied' });
    expect(refused).toHaveBeenCalledExactlyOnceWith(null);
    unsubscribe();
  });

  it('leaves alone a 403 that is no permission check, and /me itself', async () => {
    answer(403, { code: 'GRANT_NOT_ALLOWED', message: 'Not yours to grant', reason: 'ROLE_ABOVE_YOURS' });
    const { apiClient, refused, unsubscribe } = await loadWithListener();
    expect(await apiClient.post('/api/users/u1/access', {})).toMatchObject({ error: 'Not yours to grant' });
    answer(403, { code: 'FORBIDDEN', message: 'Access denied', permission: 'DEVICES_VIEW' });
    expect(await apiClient.me()).toMatchObject({ status: 403, error: 'Access denied' });
    expect(refused).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('reports a refused session of another tenant, on the tools proxy too, and leaves that session alone', async () => {
    answer(403, { code: 'TENANT_MISMATCH', message: 'Token does not belong to the requested tenant' });
    const { apiClient, refused, unsubscribe } = await loadWithListener();
    expect(await apiClient.get('/api/devices')).toMatchObject({ status: 403, ok: false });
    expect(await apiClient.get('/tools/fleet-server/api/v1/fleet/hosts')).toMatchObject({ status: 403, ok: false });
    expect(refused.mock.calls).toEqual([[null], [null]]);
    expect(mocks.forceLogout).not.toHaveBeenCalled();
    expect(mocks.refreshTokens).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("hands /me's own refusal of another tenant's session to the session query, with one request and no more", async () => {
    answer(403, { code: 'TENANT_MISMATCH', message: 'Token does not belong to the requested tenant' });
    const { apiClient, refused, unsubscribe } = await loadWithListener();
    expect(await apiClient.me()).toMatchObject({ status: 403, data: { code: 'TENANT_MISMATCH' } });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(refused).not.toHaveBeenCalled();
    expect(mocks.forceLogout).not.toHaveBeenCalled();
    expect(mocks.refreshTokens).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("keeps a tool's own 403 the tool's", async () => {
    answer(403, { code: 'FORBIDDEN', message: 'forbidden' });
    const { apiClient, refused, unsubscribe } = await loadWithListener();
    await apiClient.get('/tools/fleet-server/api/v1/fleet/hosts');
    expect(refused).not.toHaveBeenCalled();
    unsubscribe();
  });
});
