// Framework-free tests for the phone's native login and SSO signup: the Capacitor shell hands the
// page the URL the browser came back on, and the page takes the ticket off it and has the shell
// redeem it. The desktop shell keeps its tickets and answers with an outcome instead
// (native-login.test.mjs); this is its own file because platform.ts detects the shell once per process.
// Runs on Node's test module: `node --test src/lib/native-login-mobile.test.mjs`, or `npm test`.

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import './test-browser-stubs.mjs';

const TENANT_HOST = 'https://acme.openframe.example';
const SHARED_HOST = 'https://auth.openframe.example';
const APP_SCHEME = 'com.openframe.app';
const APP_CALLBACK = `${APP_SCHEME}://auth`;

let startCalls = [];
let exchangeUrls = [];
let requests = [];
let storedTokens = null;
/** What the browser comes back on: the gateway appends the devTicket to the requested redirect. */
let callbackUrl = '';
/** What the shell's exchangeTicket resolves; both shells omit an absent half. */
let exchanged = {};

/** Stands in for NativeAuthPlugin.swift / NativeAuthPlugin.java behind `Capacitor.Plugins.NativeAuth`. */
function fakeNativeAuth() {
  return {
    start: async options => {
      startCalls.push(options);
      return { callbackUrl };
    },
    exchangeTicket: async ({ url }) => {
      exchangeUrls.push(url);
      return exchanged;
    },
    getTokens: async () => ({}),
    setTokens: async tokens => {
      storedTokens = tokens;
    },
    clearTokens: async () => {},
    setTenantHost: async () => {},
  };
}

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Minimal unsigned JWT: only the payload is ever read, to recover the account after login. */
function makeJwt(payload) {
  const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${b64({ alg: 'none' })}.${b64(payload)}.sig`;
}

function resetMobileShell() {
  startCalls = [];
  exchangeUrls = [];
  requests = [];
  storedTokens = null;
  callbackUrl = `${APP_CALLBACK}?devTicket=TICKET-123`;
  exchanged = { accessToken: 'access-1', refreshToken: 'refresh-1' };
  const storage = new Map();
  globalThis.testEnv = {
    NEXT_PUBLIC_APP_MODE: 'saas-shared',
    NEXT_PUBLIC_TENANT_HOST_URL: TENANT_HOST,
    NEXT_PUBLIC_SHARED_HOST_URL: SHARED_HOST,
  };
  globalThis.window = {
    // shell-injected global names
    Capacitor: {
      isNativePlatform: () => true,
      getPlatform: () => 'ios',
      Plugins: { NativeAuth: fakeNativeAuth() },
    },
    location: { pathname: '/auth', hostname: 'localhost', origin: 'capacitor://localhost', search: '' },
    localStorage: {
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: k => storage.delete(k),
    },
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  globalThis.localStorage = globalThis.window.localStorage;
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    return json(404, {});
  };
}

resetMobileShell();
const { nativeLogin, SsoRegistrationRequiredError } = await import('./native-login.ts');
const { completeNativeSsoSignup, pendingSignupIdentity } = await import('./native-sso-signup.ts');
const { isMobileShell } = await import('./platform.ts');

beforeEach(resetMobileShell);

test('the harness runs as the phone', () => {
  assert.equal(isMobileShell(), true);
});

test('a phone login waits on the app’s scheme and redeems the ticket the callback carries', async () => {
  const result = await nativeLogin({ tenantId: 'tenant-1' });

  assert.equal(startCalls[0].callbackScheme, APP_SCHEME);
  const loginUrl = new URL(startCalls[0].url);
  assert.equal(loginUrl.searchParams.get('redirectTo'), APP_CALLBACK);
  assert.equal(loginUrl.searchParams.get('authMobile'), 'true');
  assert.deepEqual(exchangeUrls, [`${SHARED_HOST}/oauth/dev-exchange?ticket=TICKET-123`]);
  assert.deepEqual(storedTokens, { accessToken: 'access-1', refreshToken: 'refresh-1' });
  assert.equal(globalThis.localStorage.getItem('native:tenant-host-url'), TENANT_HOST);
  assert.equal(result.tenantHostChanged, false);
});

// What a gateway does with a redirect it does not allow-list: the ticket rides on the tenant landing
// instead, and that TLS-authenticated origin is the gateway.
test('an https landing still carries the login when the gateway drops the requested redirect', async () => {
  callbackUrl = 'https://other.openframe.example/?devTicket=TICKET-123';

  const result = await nativeLogin({ tenantId: 'tenant-1' });

  assert.deepEqual(exchangeUrls, [`${SHARED_HOST}/oauth/dev-exchange?ticket=TICKET-123`]);
  assert.deepEqual(storedTokens, { accessToken: 'access-1', refreshToken: 'refresh-1' });
  assert.equal(globalThis.localStorage.getItem('native:tenant-host-url'), 'https://other.openframe.example');
  assert.equal(result.tenantHostChanged, true);
});

test('a callback without a ticket fails loudly', async () => {
  callbackUrl = APP_CALLBACK;

  await assert.rejects(() => nativeLogin({ tenantId: 'tenant-1' }), /without a ticket/);
  assert.deepEqual(exchangeUrls, []);
  assert.equal(storedTokens, null);
});

test('an exchange that returns no tokens stores nothing', async () => {
  exchanged = {};

  await assert.rejects(() => nativeLogin({ tenantId: 'tenant-1' }), /returned no tokens/);
  assert.equal(storedTokens, null);
});

test('a signup callback hands its ticket to the app’s own signup screen', async () => {
  callbackUrl = `${APP_CALLBACK}?signupTicket=SIGNUP-1`;

  await assert.rejects(
    () => nativeLogin({ tenantId: 'tenant-1' }),
    error => {
      assert.ok(error instanceof SsoRegistrationRequiredError);
      assert.deepEqual(error.pending, { kind: 'ticket', ticket: 'SIGNUP-1' });
      return true;
    },
  );
  assert.deepEqual(exchangeUrls, []);
  assert.equal(storedTokens, null);
});

// The sheet's own dismissal rejects; the consent page's Back comes back through the scheme.
test('both ways a phone cancels end the login with the quiet cancel code', async () => {
  callbackUrl = `${APP_CALLBACK}?error=USER_CANCELED`;
  await assert.rejects(() => nativeLogin({ tenantId: 'tenant-1' }), /^Error: USER_CANCELED$/);

  globalThis.window.Capacitor.Plugins.NativeAuth.start = async () => Promise.reject(new Error('USER_CANCELED'));
  await assert.rejects(() => nativeLogin({ tenantId: 'tenant-1' }), /^Error: USER_CANCELED$/);
  assert.equal(storedTokens, null);
});

test('a failure code on the callback is worded with the auth server’s own sentence', async () => {
  callbackUrl = `${APP_CALLBACK}?error=ORGANIZATION_SSO_REQUIRED`;
  globalThis.fetch = async url => {
    requests.push({ url: String(url) });
    return json(200, {
      data: { authErrorMessage: { code: 'ORGANIZATION_SSO_REQUIRED', message: 'Use your organization’s sign-in.' } },
    });
  };

  await assert.rejects(() => nativeLogin({ tenantId: 'tenant-1' }), /^Error: Use your organization’s sign-in\.$/);
  assert.equal(storedTokens, null);
});

// The shipped mobile lanes bake no NEXT_PUBLIC_TENANT_HOST_URL, so a scheme callback after an
// identity-first login names no gateway: the account the token identifies does.
test('identity-first login recovers the tenant host from the issued token', async () => {
  globalThis.testEnv.NEXT_PUBLIC_TENANT_HOST_URL = '';
  const jwt = makeJwt({ sub: 'owner@acme.example' });
  exchanged = { accessToken: jwt, refreshToken: 'refresh-1' };
  globalThis.fetch = async url => {
    requests.push({ url: String(url) });
    return json(200, { domain: 'acme.openframe.example' });
  };

  const result = await nativeLogin({ provider: 'google' });

  assert.equal(new URL(startCalls[0].url).searchParams.get('redirectTo'), APP_CALLBACK);
  assert.match(requests[0].url, /\/sas\/tenant\/discover\?email=owner%40acme\.example$/);
  assert.equal(storedTokens.accessToken, jwt);
  assert.equal(globalThis.localStorage.getItem('native:tenant-host-url'), TENANT_HOST);
  assert.equal(result.tenantHostChanged, true);
});

test('the signup screen reads its identity by the ticket, and an expired ticket reads as none', async () => {
  globalThis.fetch = async url => {
    requests.push({ url: String(url) });
    return json(200, { email: 'owner@acme.example', provider: 'google' });
  };
  const identity = await pendingSignupIdentity({ kind: 'ticket', ticket: 'SIGNUP-1' });

  assert.equal(requests[0].url, `${SHARED_HOST}/sas/oauth/login/sso/pending?ticket=SIGNUP-1`);
  assert.equal(identity.email, 'owner@acme.example');
  assert.equal(identity.provider, 'google');

  globalThis.fetch = async () => json(404, {});
  assert.equal(await pendingSignupIdentity({ kind: 'ticket', ticket: 'SIGNUP-1' }), null);
});

test('a phone signup posts the organization with its ticket and redeems the devTicket it gets back', async () => {
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    return json(200, { devTicket: 'DEV-2' });
  };
  exchanged = { accessToken: 'access-2', refreshToken: 'refresh-2' };

  await completeNativeSsoSignup({
    pending: { kind: 'ticket', ticket: 'SIGNUP-1' },
    tenantName: 'Acme',
    tenantDomain: 'acme.openframe.example',
  });

  assert.equal(requests[0].url, `${SHARED_HOST}/oauth/login/sso/complete`);
  assert.equal(requests[0].init.method, 'POST');
  const body = JSON.parse(requests[0].init.body);
  assert.equal(body.ticket, 'SIGNUP-1');
  assert.equal(body.tenantName, 'Acme');
  assert.equal(body.tenantDomain, 'acme.openframe.example');
  assert.equal(typeof body.attribution?.eventId, 'string', 'the registration still carries its attribution');
  assert.deepEqual(exchangeUrls, [`${SHARED_HOST}/oauth/dev-exchange?ticket=DEV-2`]);
  assert.deepEqual(storedTokens, { accessToken: 'access-2', refreshToken: 'refresh-2' });
  assert.equal(globalThis.localStorage.getItem('native:tenant-host-url'), TENANT_HOST);
});

test('a phone signup the gateway refuses shows its sentence, or the app’s own', async () => {
  const signup = () =>
    completeNativeSsoSignup({
      pending: { kind: 'ticket', ticket: 'SIGNUP-1' },
      tenantName: 'Acme',
      tenantDomain: 'acme.openframe.example',
    });

  globalThis.fetch = async () => json(400, { error: 'This domain is already in use.' });
  await assert.rejects(signup, /^Error: This domain is already in use\.$/);

  globalThis.fetch = async () => json(500, {});
  await assert.rejects(signup, /Could not finish creating your organization/);
  assert.deepEqual(exchangeUrls, []);
  assert.equal(storedTokens, null);
});
