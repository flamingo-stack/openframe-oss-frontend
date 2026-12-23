import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';
import { config, proxy } from './proxy';

/**
 * The Edge allowlist is a deliberate second copy of `isRouteAllowedInCurrentMode`
 * (lib/app-mode.ts) — the two cannot share code, because that module reaches into
 * `platform.ts` for browser globals this runtime does not have.
 *
 * What it can share is a test. `app-mode.test.ts` pins the app-side copy; this pins
 * THIS one, so the pair cannot drift in silence: an exemption widened or narrowed on
 * one side now fails here or there.
 *
 * Driven through `proxy()` rather than the module-private `isAllowed`, so the thing
 * under test is what actually runs.
 */
function run(pathname: string, mode: string) {
  process.env.NEXT_PUBLIC_APP_MODE = mode;
  return proxy(new NextRequest(new URL(`https://openframe.ai${pathname}`)));
}

/** A redirect carries the target; a pass-through does not redirect at all. */
function redirectedTo(pathname: string, mode: string): string | null {
  const response = run(pathname, mode);
  return response.status === 307 || response.status === 308 || response.status === 302
    ? (response.headers.get('location') ?? '')
    : null;
}

afterEach(() => {
  delete process.env.NEXT_PUBLIC_APP_MODE;
});

/**
 * `/mobile` was the mobile-app install page. It is gone (the website's download page
 * replaced it), so it carries no exemption: it is an ordinary path under the mode rules.
 */
describe('the mode rules in the Edge proxy', () => {
  it('gives the removed /mobile path no exemption in saas-shared', () => {
    expect(redirectedTo('/mobile', 'saas-shared')).toContain('/auth');
    expect(redirectedTo('/mobile/', 'saas-shared')).toContain('/auth');
  });

  it('keeps the account-deletion page reachable in saas-shared, which allows almost nothing else', () => {
    expect(redirectedTo('/account-deletion', 'saas-shared')).toBeNull();
  });

  it('serves the RFC 9116 security.txt signed out in every mode', () => {
    for (const mode of ['saas-shared', 'saas-tenant', 'oss-tenant']) {
      expect(redirectedTo('/.well-known/security.txt', mode)).toBeNull();
    }
  });

  it('opens only security.txt under /.well-known in saas-shared', () => {
    expect(redirectedTo('/.well-known/other.txt', 'saas-shared')).toContain('/auth');
  });

  it('preserves the query string when it does redirect', () => {
    process.env.NEXT_PUBLIC_APP_MODE = 'saas-shared';
    const response = proxy(new NextRequest(new URL('https://openframe.ai/mobiles?fbclid=abc&utm_source=qr')));
    expect(response.headers.get('location')).toContain('fbclid=abc');
    expect(response.headers.get('location')).toContain('utm_source=qr');
  });
});

describe("Manhattan v2's dashboard", () => {
  it("sends a SaaS tenant's /dashboard to Start Work on the server, with its query", () => {
    // The path keeps the request's trailing-slash form (NextURL); either lands on Start Work.
    expect(redirectedTo('/dashboard', 'saas-tenant')).toMatch(/^https:\/\/openframe\.ai\/mingo\/?$/);
    expect(redirectedTo('/dashboard/', 'saas-tenant')).toMatch(/^https:\/\/openframe\.ai\/mingo\/?$/);
    process.env.NEXT_PUBLIC_APP_MODE = 'saas-tenant';
    const response = proxy(new NextRequest(new URL('https://openframe.ai/dashboard/?utm_source=mail')));
    expect(response.headers.get('location')).toMatch(/^https:\/\/openframe\.ai\/mingo\/?\?utm_source=mail$/);
  });

  it("keeps an OSS tenant's dashboard, and the SaaS tenant's other pages", () => {
    expect(redirectedTo('/dashboard', 'oss-tenant')).toBeNull();
    expect(redirectedTo('/dashboard/settings', 'saas-tenant')).toBeNull();
    expect(redirectedTo('/devices', 'saas-tenant')).toBeNull();
  });
});

describe('robots.txt', () => {
  /** What the proxy answers itself; null when the app's own robots.ts, which blocks everything, answers. */
  async function robots(mode: string, headers: Record<string, string>): Promise<string | null> {
    process.env.NEXT_PUBLIC_APP_MODE = mode;
    const response = proxy(new NextRequest(new URL('http://pod:3000/robots.txt'), { headers }));
    return response.headers.get('x-middleware-next') ? null : response.text();
  }

  it('reaches the proxy, while the static files still skip it', () => {
    const matches = (path: string) => config.matcher.some(source => new RegExp(`^${source}$`).test(path));
    expect(matches('/robots.txt')).toBe(true);
    expect(matches('/_next/static/a.js')).toBe(false);
    expect(matches('/assets/openframe/og-image.png')).toBe(false);
  });

  it('lets search engines read only the root, Sign Up and Login on openframe.ai', async () => {
    const lines = (await robots('saas-shared', { host: 'pod:3000', 'x-forwarded-host': 'openframe.ai' }))?.split('\n');
    expect(lines).toEqual([
      'User-Agent: *',
      'Allow: /$',
      'Allow: /auth$',
      'Allow: /auth/$',
      'Allow: /auth/login$',
      'Allow: /auth/login/$',
      'Allow: /_next/',
      'Allow: /assets/',
      'Disallow: /',
      '',
    ]);
    expect(await robots('saas-shared', { host: 'openframe.ai' })).not.toBeNull();
  });

  it('keeps every other host and mode blocked', async () => {
    for (const host of ['auth.openframe.ai', 'openframe.miami', 'qa.openframe.build', 'acme.openframe.ai']) {
      expect(await robots('saas-shared', { host: 'pod:3000', 'x-forwarded-host': host })).toBeNull();
    }
    expect(await robots('saas-tenant', { 'x-forwarded-host': 'openframe.ai' })).toBeNull();
    expect(await robots('oss-tenant', { 'x-forwarded-host': 'openframe.ai' })).toBeNull();
  });

  it('believes the host the gateway appended, not one the visitor sent', async () => {
    expect(await robots('saas-shared', { 'x-forwarded-host': 'openframe.ai, auth.openframe.ai' })).toBeNull();
  });
});
