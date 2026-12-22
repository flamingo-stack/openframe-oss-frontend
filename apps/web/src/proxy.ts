import { type NextRequest, NextResponse } from 'next/server';
import { aiSettingsRedirect } from '@/lib/ai-settings-new-place';
import { routes } from '@/lib/routes';

type AppMode = 'oss-tenant' | 'saas-tenant' | 'saas-shared';

function getMode(): AppMode {
  const raw = process.env.NEXT_PUBLIC_APP_MODE as AppMode | undefined;
  return (raw as AppMode) || 'oss-tenant';
}

function isAllowed(pathname: string): boolean {
  const mode = getMode();

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/static') ||
    pathname.startsWith('/favicon') ||
    pathname.startsWith('/assets') ||
    pathname.startsWith('/icons') ||
    pathname === '/robots.txt'
  ) {
    return true;
  }

  // RFC 9116 security contact (public/.well-known/security.txt, written by the
  // hub's documentation run, never by hand): scanners and researchers fetch it
  // signed out, on any host, so it is open in every mode — saas-shared would
  // otherwise send it to `/auth`.
  if (pathname === '/.well-known/security.txt') {
    return true;
  }

  // Account-deletion instructions: reachable in every mode, signed out. Both app
  // stores require a deletion URL that resolves in a browser with no app install
  // and no account, and the canonical one is on the saas-shared host — the only
  // host identical for every tenant, and the mode that otherwise redirects
  // everything but `/auth` away. Mirrors `isRouteAllowedInCurrentMode`
  // (lib/app-mode.ts); the two allowlists are deliberately separate because this
  // one runs in the Edge runtime and must not pull in browser globals.
  if (pathname.startsWith('/account-deletion')) {
    return true;
  }

  if (mode === 'saas-shared') {
    return pathname.startsWith('/auth') || pathname === '/';
  }

  if (mode === 'saas-tenant') {
    return !pathname.startsWith('/auth');
  }

  return true;
}

function defaultRedirect(): string {
  const mode = getMode();
  if (mode === 'saas-shared') return '/auth';
  if (mode === 'saas-tenant') return '/mingo';
  return '/auth';
}

/** The Settings card's AI settings page: an OSS tenant's; on a SaaS tenant each tab has moved. */
const AI_SETTINGS_PATH = routes.settings.aiSettings();

/**
 * Pages a SaaS tenant's shell (Manhattan v2) does not have, sent to their place before they load. Each page's own client
 * redirect stays for what this does not see (the native shells' static export).
 *
 * - `/dashboard`: `app/(app)/dashboard/page.tsx` sends it to Start Work, but only in the browser, after the page has
 *   drawn the old dashboard's skeleton and an empty page. Sent here first, a load of `/dashboard` (a bookmark, a
 *   reload, an old link) lands on Start Work without drawing a page it leaves. The query string rides along, as below.
 * - `/settings/ai-settings`: each tab lives in Mingo's section or Settings › Device Guardrails
 *   (`aiSettingsRedirect`, CU-17tkuw6h6eq), its edit form open when the address asked for it.
 *
 * Both forms of each path: `trailingSlash` redirects to the slash form before this runs, and a request may come either
 * way. A temporary redirect (307): a browser does not keep it, so a revert reaches everyone.
 */
function shellRedirect(url: NextRequest['nextUrl']): NextRequest['nextUrl'] | URL | null {
  if (getMode() !== 'saas-tenant') return null;
  const { pathname } = url;
  if (pathname === '/dashboard' || pathname === '/dashboard/') {
    const target = url.clone();
    target.pathname = '/mingo';
    return target;
  }
  if (pathname === AI_SETTINGS_PATH || pathname === `${AI_SETTINGS_PATH}/`) {
    return new URL(aiSettingsRedirect(url.searchParams), url.href);
  }
  return null;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const shellTarget = shellRedirect(request.nextUrl);
  if (shellTarget) {
    return NextResponse.redirect(shellTarget, 307);
  }

  if (!isAllowed(pathname)) {
    // clone() carries the query string over and only `pathname` is reassigned — deliberately.
    // Ad traffic lands here as `/something?fbclid=…&utm_source=…`; building a fresh URL, or
    // redirecting to a bare string, would strip those and the Meta pixel would never write
    // the `_fbc` cookie for that visit. See src/lib/registration-attribution.ts.
    const url = request.nextUrl.clone();
    url.pathname = defaultRedirect();
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/|static/|favicon|assets/|icons/|robots\\.txt$).*)'],
};
