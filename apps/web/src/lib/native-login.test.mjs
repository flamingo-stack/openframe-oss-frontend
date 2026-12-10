// Framework-free tests for the native-shell OAuth login and SSO-signup flows.
//
// The frontend repo has no test runner; these run on Node's built-in test module with its
// native TypeScript stripping — `node --test src/lib/native-login.test.mjs`, or `npm test`.
//
// nativeLogin pulls in the whole auth graph (auth-api-client -> token-store -> force-logout),
// so the loader hooks below stand in for what bundlers give the app: extensionless/`@/`
// resolution, plus two module stubs for packages that assume a browser at import time
// (next-runtime-env is CJS-only here, and the core-lib hooks barrel touches `document` at
// module scope). Everything under src/lib runs for real.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

const SRC = new URL('../', import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next-runtime-env') return { url: 'stub:next-runtime-env', shortCircuit: true };
    if (specifier === '@flamingo-stack/openframe-frontend-core/hooks') {
      return { url: 'stub:core-hooks', shortCircuit: true };
    }
    const spec = specifier.startsWith('@/') ? `${SRC}${specifier.slice(2)}` : specifier;
    if (/^(\.\.?\/|file:)/.test(spec) && !/\.[a-z]+$/.test(spec)) {
      return nextResolve(`${spec}.ts`, context);
    }
    return nextResolve(spec, context);
  },
  load(url, context, nextLoad) {
    if (url === 'stub:next-runtime-env') {
      return { format: 'module', shortCircuit: true, source: 'export const env = k => globalThis.testEnv[k];' };
    }
    if (url === 'stub:core-hooks') {
      return { format: 'module', shortCircuit: true, source: 'export const clearAuthedImageCache = () => {};' };
    }
    return nextLoad(url, context);
  },
});

// Touches no browser global, so it can load before the shell is faked below.
const { DESKTOP_APP_SCHEME, readDesktopAuthReturn } = await import('./desktop-auth-return.ts');

const TENANT_HOST = 'https://acme.openframe.example';
const SHARED_HOST = 'https://auth.openframe.example';

let startCalls = [];
let storedTokens = null;
/** The bearer the shell answers a redeemed session ticket with. */
let sessionAccessToken = 'access-1';

/**
 * Stands in for the Tauri shell's `__OPENFRAME_SHELL__.nativeAuth` bridge. `start` completes
 * the way the gateway does — by appending the devTicket to the login URL's own `redirectTo`
 * (`?` or `&`, by whether it already has a `?`). A landing on the hand-off page reaches the
 * shell only as the scheme URL the page launches, which the shell reads itself: the page gets
 * the outcome (`LoginOutcome` in lib.rs), never the ticket.
 * Without a redirect, or with a page launching a scheme the shell does not wait on, the real
 * shell simply never sees a callback and the promise hangs forever; a rejection is the
 * testable stand-in for that.
 */
function fakeNativeAuth() {
  return {
    start: async options => {
      startCalls.push(options);
      const redirectTo = new URL(options.url).searchParams.get('redirectTo');
      if (!redirectTo) throw new Error('no redirectTo — the real shell would wait for a callback that never comes');
      if (!options.callbackScheme) throw new Error('no callbackScheme — the shell has no scheme to wait on');
      const landing = `${redirectTo}${redirectTo.includes('?') ? '&' : '?'}devTicket=TICKET-123`;
      const handoff = readDesktopAuthReturn(new URL(landing));
      if (handoff.kind === 'none' || !handoff.appUrl.startsWith(`${options.callbackScheme}://`)) {
        throw new Error('the hand-off page launches a scheme the shell is not waiting on');
      }
      return { outcome: 'session', accessToken: sessionAccessToken };
    },
    getTokens: async () => ({}),
    setTokens: async tokens => {
      storedTokens = tokens;
    },
    clearTokens: async () => {},
    setTenantHost: async () => {},
  };
}

/** Minimal unsigned JWT — only the payload is ever read, to recover the account after login. */
function makeJwt(payload) {
  const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${b64({ alg: 'none' })}.${b64(payload)}.sig`;
}

/**
 * Desktop shell (Tauri globals) in saas-shared mode — the mode whose browser logins
 * deliberately drop a caller-supplied redirectTo.
 */
function resetDesktopShell() {
  startCalls = [];
  storedTokens = null;
  sessionAccessToken = 'access-1';
  const storage = new Map();
  globalThis.testEnv = {
    NEXT_PUBLIC_APP_MODE: 'saas-shared',
    NEXT_PUBLIC_TENANT_HOST_URL: TENANT_HOST,
    NEXT_PUBLIC_SHARED_HOST_URL: SHARED_HOST,
  };
  globalThis.window = {
    // shell-injected global names
    __TAURI__: {},
    __OPENFRAME_SHELL__: { nativeAuth: fakeNativeAuth() },
    location: { pathname: '/auth', hostname: 'localhost', origin: 'null', search: '' },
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
}

// platform.ts memoizes the shell kind per module instance, so this file is desktop-only
// by construction — mobile/web belong in their own file if they ever get one.
resetDesktopShell();
const { completeNativeSsoSignup, nativeLogin, NativeLoginError, pendingSignupIdentity } =
  await import('./native-login.ts');
const { getDesktopSignInWait } = await import('./desktop-sign-in-wait.ts');

beforeEach(resetDesktopShell);

test('desktop login returns through the hand-off page on the shared host', async () => {
  await nativeLogin({ tenantId: 'tenant-1', provider: 'google' });

  assert.equal(startCalls.length, 1);
  const url = new URL(startCalls[0].url);

  assert.equal(url.origin, SHARED_HOST, 'shared mode logs in through the shared auth host');
  assert.equal(
    url.searchParams.get('redirectTo'),
    `${SHARED_HOST}/auth/desktop-return/#`,
    'the gateway honours only this exact string, so it must match its allow-list entry',
  );
  assert.equal(url.searchParams.get('tenantId'), 'tenant-1');
  assert.equal(url.searchParams.get('provider'), 'google');
});

test('identity-first desktop login returns through the same page', async () => {
  await nativeLogin({ provider: 'google' });

  assert.equal(new URL(startCalls[0].url).searchParams.get('redirectTo'), `${SHARED_HOST}/auth/desktop-return/#`);
});

test('desktop login asks for the ticket the same way mobile does', async () => {
  await nativeLogin({ tenantId: 'tenant-1' });

  const options = startCalls[0];
  const url = new URL(options.url);

  // Without authMobile the callback carries no ticket at all wherever dev-ticket
  // issuance is off (prod) — the shell then waits on a URL that never comes.
  assert.equal(url.searchParams.get('authMobile'), 'true');
  assert.equal(
    options.callbackScheme,
    DESKTOP_APP_SCHEME,
    'the scheme the shell waits on is the one the hand-off page launches',
  );
});

test('desktop login without a shared host fails before opening the browser', async () => {
  globalThis.testEnv.NEXT_PUBLIC_SHARED_HOST_URL = '';

  await assert.rejects(() => nativeLogin({ tenantId: 'tenant-1' }), /No shared auth host/);
  assert.equal(startCalls.length, 0, 'a browser opened here would only run out the five-minute timeout');
});

// The bridge has no ticket exchange any more, so the session can only be the one the shell redeemed,
// and the page commits it by naming its bearer: no refresh token passes through the page.
test('saas-shared desktop login commits the session the shell redeemed and keeps the boot host', async () => {
  const result = await nativeLogin({ tenantId: 'tenant-1' });

  assert.deepEqual(storedTokens, { accessToken: 'access-1', refreshToken: undefined });
  assert.equal(result.tenantHostChanged, false, 'the scheme callback leaves the discovered host standing');
});

test('a discovered tenant domain overrides the boot host and is reported as a change', async () => {
  const result = await nativeLogin({ tenantId: 'tenant-1', tenantDomain: 'other.openframe.example' });

  assert.equal(result.tenantHostChanged, true);
});

// The hand-off page forwards these and the shell passes them on: the app has to act on them,
// not fail them, or the page's "finish in the app" and "canceled" copy would be a lie.
test('a signup callback hands the pending identity to the app’s own signup screen', async () => {
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.start = async () => ({ outcome: 'signup' });

  await assert.rejects(
    () => nativeLogin({ tenantId: 'tenant-1' }),
    error => error.name === 'SsoRegistrationRequiredError' && error.pending.kind === 'shell',
  );
});

test('a desktop signup reads its identity through the shell, which holds the ticket', async () => {
  const identity = { email: 'owner@acme.example', firstName: null, lastName: null, provider: 'google' };
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.pendingSignup = async () => identity;
  assert.deepEqual(await pendingSignupIdentity({ kind: 'shell' }), identity);

  // Expired, or nothing held: the screen's "sign-up session expired" path.
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.pendingSignup = async () => Promise.reject('HTTP 409');
  assert.equal(await pendingSignupIdentity({ kind: 'shell' }), null);
});

test('a desktop signup is finished by the shell and commits its session', async () => {
  let asked = null;
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.completeSignup = async options => {
    asked = options;
    return { outcome: 'session', accessToken: 'access-2' };
  };

  await completeNativeSsoSignup({
    pending: { kind: 'shell' },
    tenantName: 'Acme',
    tenantDomain: 'acme.openframe.example',
  });

  assert.equal(asked.tenantName, 'Acme');
  assert.equal(asked.tenantDomain, 'acme.openframe.example');
  assert.equal('ticket' in asked, false, 'the page has no ticket to send');
  assert.deepEqual(storedTokens, { accessToken: 'access-2', refreshToken: undefined });
  assert.equal(globalThis.localStorage.getItem('native:tenant-host-url'), 'https://acme.openframe.example');
});

test('a desktop signup the gateway refuses shows its sentence, or the app’s own', async () => {
  const signup = () =>
    completeNativeSsoSignup({ pending: { kind: 'shell' }, tenantName: 'Acme', tenantDomain: 'acme.openframe.example' });

  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.completeSignup = async () =>
    Promise.reject('This domain is already in use.');
  await assert.rejects(signup, /^Error: This domain is already in use\.$/);

  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.completeSignup = async () => Promise.reject(null);
  await assert.rejects(signup, /Could not finish creating your organization/);
  assert.equal(storedTokens, null);
});

test('a canceled callback ends the login with the quiet cancel code', async () => {
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.start = async () => ({ outcome: 'error', code: 'USER_CANCELED' });

  await assert.rejects(() => nativeLogin({ tenantId: 'tenant-1' }), /^Error: USER_CANCELED$/);
  assert.equal(storedTokens, null);
});

// The desktop bridge rejects with the shell's bare string, not an Error.
test('the shell’s timeout becomes the “didn’t finish” toast', async () => {
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.start = async () => Promise.reject('LOGIN_TIMEOUT');

  await assert.rejects(
    () => nativeLogin({ tenantId: 'tenant-1' }),
    error =>
      error instanceof NativeLoginError &&
      error.title === 'Sign-in didn’t finish' &&
      /within 5 minutes/.test(error.message),
  );
});

test('a callback with no outcome becomes the same “didn’t finish” toast', async () => {
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.start = async () => Promise.reject('LOGIN_INCOMPLETE');

  await assert.rejects(
    () => nativeLogin({ tenantId: 'tenant-1' }),
    error =>
      error instanceof NativeLoginError &&
      error.title === 'Sign-in didn’t finish' &&
      /without a sign-in result/.test(error.message),
  );
});

test('the app’s Cancel ends the login with the quiet cancel code', async () => {
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.start = async () => Promise.reject('USER_CANCELED');

  await assert.rejects(() => nativeLogin({ tenantId: 'tenant-1' }), /^Error: USER_CANCELED$/);
});

test('the wait is on screen only while the browser runs', async () => {
  let duringStart = null;
  const start = globalThis.window.__OPENFRAME_SHELL__.nativeAuth.start;
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.start = async options => {
    duringStart = getDesktopSignInWait();
    return start(options);
  };

  await nativeLogin({ tenantId: 'tenant-1', email: 'owner@acme.example' });

  assert.equal(duringStart?.loginUrl, startCalls[0].url, 'Reopen sends the browser to the same sign-in');
  assert.equal(duringStart?.email, 'owner@acme.example');
  assert.equal(getDesktopSignInWait(), null);
});

test('a failure code is worded with the auth server’s own sentence', async () => {
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.start = async () => ({
    outcome: 'error',
    code: 'ORGANIZATION_SSO_REQUIRED',
  });
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        data: { authErrorMessage: { code: 'ORGANIZATION_SSO_REQUIRED', message: 'Use your organization’s sign-in.' } },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

  await assert.rejects(
    () => nativeLogin({ tenantId: 'tenant-1' }),
    error => !(error instanceof NativeLoginError) && error.message === 'Use your organization’s sign-in.',
  );
});

// Not an auth-server code: asked about it, the server would answer with its generic sentence.
test('an outcome the app words itself is worded without asking the auth server', async () => {
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.start = async () => ({ outcome: 'error', code: 'SESSION_EXPIRED' });
  let asked = false;
  globalThis.fetch = async () => {
    asked = true;
    return new Response(
      JSON.stringify({ data: { authErrorMessage: { code: 'UNEXPECTED', message: 'An unexpected error occurred.' } } }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  await assert.rejects(() => nativeLogin({ tenantId: 'tenant-1' }), /^Error: Your sign-in session expired/);
  assert.equal(asked, false, 'SESSION_EXPIRED is worded by the app, never looked up');
});

// On desktop any page can launch the scheme while a login waits, so the `error` value is not the
// app's to repeat: a sentence there would become a "Login Failed" toast in the app's own voice.
test('an outcome that is not a code is never shown', async () => {
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.start = async () => ({
    outcome: 'error',
    code: 'Your account is locked. Call 555-0100',
  });

  await assert.rejects(
    () => nativeLogin({ tenantId: 'tenant-1' }),
    error => error instanceof NativeLoginError && error.title === 'Sign-in didn’t finish' && !/555/.test(error.message),
  );
});

test('a failure code still says what failed when the auth server cannot be asked', async () => {
  globalThis.window.__OPENFRAME_SHELL__.nativeAuth.start = async () => ({
    outcome: 'error',
    code: 'ORGANIZATION_SSO_REQUIRED',
  });
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch');
  };

  await assert.rejects(() => nativeLogin({ tenantId: 'tenant-1' }), /ORGANIZATION_SSO_REQUIRED/);
});

// The shipped mobile lanes bake no NEXT_PUBLIC_TENANT_HOST_URL, so an identity-first login (nothing
// typed, no discovery) has nothing naming the tenant gateway. Recovering it from the token is what
// keeps that path from dead-ending — it is the whole reason the button works on a cold screen.
test('identity-first login recovers the tenant host from the issued token', async () => {
  globalThis.testEnv.NEXT_PUBLIC_TENANT_HOST_URL = '';
  const jwt = makeJwt({ sub: 'owner@acme.example' });
  sessionAccessToken = jwt;

  let discoveryUrl = null;
  globalThis.fetch = async url => {
    discoveryUrl = String(url);
    return new Response(JSON.stringify({ domain: 'acme.openframe.example' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const result = await nativeLogin({ provider: 'google' });

  assert.match(discoveryUrl, /owner%40acme\.example/, 'looks the tenant up by the token subject');
  assert.equal(storedTokens.accessToken, jwt, 'tokens are kept once a gateway is known');
  assert.equal(
    globalThis.localStorage.getItem('native:tenant-host-url'),
    'https://acme.openframe.example',
    'the discovered domain becomes the tenant gateway',
  );
  assert.equal(result.tenantHostChanged, true, 'boot host was empty, so the caller must reload onto it');
});

test('identity-first login fails loudly when the tenant host cannot be recovered', async () => {
  globalThis.testEnv.NEXT_PUBLIC_TENANT_HOST_URL = '';
  sessionAccessToken = makeJwt({ sub: 'owner@acme.example' });
  globalThis.fetch = async () =>
    new Response(JSON.stringify({}), { status: 200, headers: { 'content-type': 'application/json' } });

  await assert.rejects(() => nativeLogin({ provider: 'google' }), /Could not determine your organization/);
  assert.equal(storedTokens, null, 'a session that cannot reach its gateway is never stored');
});
