import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';
import { proxy } from './proxy';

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

describe("the Settings card's AI settings on a SaaS tenant (CU-17tkuw6h6eq)", () => {
  /** The redirect's status and where it points, as a path with its query. */
  function sent(pathAndQuery: string, mode = 'saas-tenant'): { status: number; to: string | null } {
    const response = run(pathAndQuery, mode);
    const location = response.headers.get('location');
    return { status: response.status, to: location ? new URL(location).pathname + new URL(location).search : null };
  }

  it("sends each tab to its own page before the old one loads, in both forms of the path, with a 307 browsers don't keep", () => {
    for (const path of ['/settings/ai-settings', '/settings/ai-settings/']) {
      expect(sent(path)).toEqual({ status: 307, to: '/mingo/customization' });
      expect(sent(`${path}?tab=mingo`)).toEqual({ status: 307, to: '/mingo/customization' });
      expect(sent(`${path}?tab=customer`)).toEqual({ status: 307, to: '/mingo/customization?tab=fae' });
      expect(sent(`${path}?tab=guardrails`)).toEqual({ status: 307, to: '/mingo/settings' });
      expect(sent(`${path}?tab=device-guardrails`)).toEqual({ status: 307, to: '/settings/device-guardrails' });
    }
  });

  it('keeps edit mode and the params it does not know', () => {
    expect(sent('/settings/ai-settings/?tab=customer&edit=true').to).toBe('/mingo/customization?tab=fae&edit=true');
    expect(sent('/settings/ai-settings/?tab=guardrails&edit=true').to).toBe('/mingo/settings?edit=true');
    expect(sent('/settings/ai-settings?tab=device-guardrails&edit=true').to).toBe(
      '/settings/device-guardrails?edit=true',
    );
    expect(sent('/settings/ai-settings?edit=true&utm_source=mail').to).toBe(
      '/mingo/customization?edit=true&utm_source=mail',
    );
  });

  it("keeps an OSS tenant's page, and the SaaS tenant's pages beside it", () => {
    expect(redirectedTo('/settings/ai-settings?tab=guardrails&edit=true', 'oss-tenant')).toBeNull();
    expect(redirectedTo('/settings/ai-settings/', 'oss-tenant')).toBeNull();
    expect(redirectedTo('/settings/device-guardrails/', 'saas-tenant')).toBeNull();
    expect(redirectedTo('/settings/', 'saas-tenant')).toBeNull();
    expect(redirectedTo('/settings/ai-settings-other/', 'saas-tenant')).toBeNull();
  });
});
