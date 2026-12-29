/**
 * A page of our sites that this app has too opens here, whichever site the address names and whatever carries it: a link
 * in an answer or a document, a record's card, its chip. Any other opens on its site. The table is the app's own route
 * registry, so nothing here lists the Help Center's pages: `every Help Center page …` reads the folders.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  type ChatRef,
  navLinkTarget,
  resolveCardDestination,
  resolveSourceRowCTA,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import type { ChatRuntime } from '@flamingo-stack/openframe-frontend-core/contexts';
import { ownRouteOf } from '@flamingo-stack/openframe-frontend-core/utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ShownLegalDocument, shownLegalDocumentTypes } from './legal-documents';
import { ownPages } from './own-page';

const shell = vi.hoisted(() => ({ mobile: false }));
vi.mock('@/lib/platform', async importOriginal => ({
  ...(await importOriginal<object>()),
  isMobileShell: () => shell.mobile,
}));

/** The hub's list (`GET /api/legal`), each document at the path the hub gives it. */
const HUB_ROUTES = {
  privacy: '/privacy-policy',
  terms: '/terms-of-service',
  payment: '/payment-terms',
  license: '/license',
  security: '/security-policy',
} as const;
const legalDocuments = () =>
  shownLegalDocumentTypes(shell.mobile).map(
    docType => ({ docType, title: docType, route: HUB_ROUTES[docType], published: true }) as ShownLegalDocument,
  );

const ownPage = (href: string, hasOpensec = true) => ownRouteOf(href, ownPages(hasOpensec, legalDocuments()));

afterEach(() => {
  shell.mobile = false;
});

const OPENS_HERE = [
  ['https://www.flamingo.run/payment-terms', '/help-center/legal/payment'],
  ['https://www.flamingo.run/payment-terms#3-plans', '/help-center/legal/payment#3-plans'],
  ['https://www.flamingo.run/privacy-policy', '/help-center/legal/privacy'],
  ['https://www.opensec.ai/security-policy', '/help-center/legal/security'],
  ['https://hub.openframe.ai/payment-terms', '/help-center/legal/payment'],
  ['https://www.flamingo.run/trust-center', '/help-center/trust-center'],
  ['https://www.flamingo.run/download', '/settings/download-apps'],
  ['https://hub.openframe.ai/roadmap?search=86ad#roadmap-86ad', '/help-center/roadmap?search=86ad#roadmap-86ad'],
  [
    'https://hub.openframe.ai/bug-fixes-and-enhancements?search=86ae',
    '/help-center/bug-fixes-and-enhancements?search=86ae',
  ],
  ['https://hub.openframe.ai/releases', '/help-center/releases'],
  ['https://www.flamingo.run/releases/v1-5-81#notes', '/help-center/releases/detail?slug=v1-5-81#notes'],
  ['https://hub.openframe.ai/onboarding-guides/mac', '/help-center/onboarding-guides/detail?slug=mac'],
  ['https://hub.openframe.ai/faqs#faq-item-49', '/help-center/faqs#faq-item-49'],
  [
    'https://hub.openframe.ai/tickets?ticket=T-1&search=T-1#ticket-T-1',
    '/help-center/tickets?ticket=T-1&search=T-1#ticket-T-1',
  ],
  [
    'https://www.flamingo.run/knowledge-base/openframe-cli/README.md',
    '/help-center/knowledge-base/openframe-cli/README.md',
  ],
  ['https://hub.openframe.ai/knowledge-base/cli/run%20tests.md', '/help-center/knowledge-base/cli/run%20tests.md'],
  ['https://www.opensec.ai/stories/nemesis-iis/', '/help-center/stories/detail?slug=nemesis-iis'],
  ['https://www.opensec.ai/stories?urgency=act-today', '/help-center/stories?urgency=act-today'],
  ['https://www.opensec.ai/cves/CVE-2026-14457', '/help-center/cves/detail?slug=CVE-2026-14457'],
] as const;

const OPENS_ON_ITS_SITE = [
  'https://www.flamingo.run/',
  'https://www.flamingo.run/pricing',
  // Another site's FAQs are not the ones this app shows.
  'https://www.flamingo.run/faqs',
  'https://www.openmsp.ai/faqs#faq-item-49',
  'https://hub.openframe.ai/case-studies/acme',
  'https://hub.openframe.ai/webinars/x',
  'https://www.flamingo.run/blog/openframe-vs-atera',
  'https://www.opensec.ai/authors/ada-lovelace',
  'https://www.opensec.ai/developers',
  'https://www.opensec.ai/stories/rss.xml',
  'https://opensec.ai.evil.example/stories/nemesis-iis',
  'https://example.com/privacy-policy',
] as const;

describe('ownPages', () => {
  it.each(OPENS_HERE)('opens %s in the app', (href, expected) => {
    expect(ownPage(href)).toBe(expected);
  });

  it.each(OPENS_ON_ITS_SITE)('leaves %s on its site', href => {
    expect(ownPage(href)).toBeNull();
  });

  it('has no security stories in a workspace without them', () => {
    expect(ownPage('https://www.opensec.ai/stories/nemesis-iis', false)).toBeNull();
    expect(ownPage('https://www.opensec.ai/cves/CVE-2026-14457', false)).toBeNull();
    expect(ownPage('https://www.opensec.ai/privacy-policy', false)).toBe('/help-center/legal/privacy');
  });

  it('leaves the pages the phone apps have not on the website', () => {
    shell.mobile = true;
    expect(ownPage('https://www.flamingo.run/payment-terms')).toBeNull();
    expect(ownPage('https://www.flamingo.run/download')).toBeNull();
    expect(ownPage('https://www.flamingo.run/privacy-policy')).toBe('/help-center/legal/privacy');
  });
});

describe('a card, a chip and a written link of one page', () => {
  const runtime = {
    source: 'openframe',
    navigation: { mode: 'host', ownPage: (href: string) => ownPage(href) },
  } as unknown as ChatRuntime;
  const opened = (url: string) => {
    const ref: ChatRef = { type: 'product_release', id: '86ad3qvv5', title: 'T', url };
    const card = resolveCardDestination({ chatRef: { ...ref, url: null }, item: { url }, ctx: {} });
    const chip = resolveSourceRowCTA({ documentType: ref.type, id: ref.id, title: ref.title, externalUrl: url });
    return [
      navLinkTarget(runtime, card.url ?? '', card.targetPlatform),
      navLinkTarget(runtime, chip.href ?? '', chip.targetPlatform),
      navLinkTarget(runtime, url),
    ].map(({ href, isNewTab }) => ({ href, isNewTab }));
  };

  it.each(OPENS_HERE)('%s: all in the app, in this tab', (href, expected) => {
    const here = { href: expected, isNewTab: false };
    expect(opened(href)).toEqual([here, here, here]);
  });

  it.each(OPENS_ON_ITS_SITE)('%s: all on its site, in a new tab', href => {
    const there = { href, isNewTab: true };
    expect(opened(href)).toEqual([there, there, there]);
  });
});

/** Every page folder of the Help Center, as the route it serves (`[...path]` and `[docType]` are one address each). */
function helpCenterPages(folder = join(__dirname), route = '/help-center'): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    if (entry.isFile()) return entry.name === 'page.tsx' ? [route] : [];
    return helpCenterPages(join(folder, entry.name), `${route}/${entry.name}`);
  });
}

it('every Help Center page is where a page of our sites opens', () => {
  // A new page fails here until the registry names it, at the path its page has on our sites.
  const opened = Object.entries(ownPages(true, legalDocuments())).map(
    ([, route]) => (typeof route === 'string' ? route : route('x', 'openframe'))?.split('?')[0],
  );
  const served = (page: string) => {
    const base = page.replace(/\/\[.*$/, '/');
    return opened.some(route => (base === page ? route === page : route?.startsWith(base)));
  };
  // The Help Center's own front page is no page of our sites.
  expect(helpCenterPages().filter(page => page !== '/help-center' && !served(page))).toEqual([]);
});
