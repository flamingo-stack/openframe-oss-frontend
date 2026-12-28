/**
 * An address of a page this app has too opens here, whoever wrote it (a cited website page, a link in an answer or in a
 * document); any other keeps its own site. Asked by the lib's link decision (`navigation.ownPage`).
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { LEGAL_DOCUMENT_PATHS, LEGAL_DOCUMENT_TYPES } from '@flamingo-stack/openframe-frontend-core/utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openframeContentLinks } from './help-center-content-href';

const shell = vi.hoisted(() => ({ mobile: false }));
vi.mock('@/lib/platform', async importOriginal => ({
  ...(await importOriginal<object>()),
  isMobileShell: () => shell.mobile,
}));

const ownPage = (href: string, hasOpensec = true) => openframeContentLinks({ hasOpensec }).ownPage(href);

afterEach(() => {
  shell.mobile = false;
});

describe('ownPage', () => {
  it.each([
    ['https://www.flamingo.run/payment-terms', '/help-center/legal/payment'],
    ['https://www.flamingo.run/payment-terms#3-plans', '/help-center/legal/payment#3-plans'],
    ['https://www.flamingo.run/privacy-policy', '/help-center/legal/privacy'],
    ['https://www.flamingo.run/terms-of-service', '/help-center/legal/terms'],
    ['https://www.flamingo.run/license', '/help-center/legal/license'],
    ['https://www.opensec.ai/security-policy', '/help-center/legal/security'],
    ['https://www.flamingo.run/trust-center', '/help-center/trust-center'],
    ['https://www.flamingo.run/download', '/settings/download-apps'],
    ['https://www.flamingo.run/roadmap-and-releases', '/help-center/roadmap'],
    ['https://www.flamingo.run/roadmap-and-releases?tab=delivery', '/help-center/bug-fixes-and-enhancements'],
    ['https://www.flamingo.run/roadmap-and-releases?tab=product-releases', '/help-center/releases'],
    ['https://www.flamingo.run/releases/v1-5-81#notes', '/help-center/releases/detail?slug=v1-5-81#notes'],
    ['https://hub.openframe.ai/releases/v1-5-81', '/help-center/releases/detail?slug=v1-5-81'],
    ['https://hub.openframe.ai/payment-terms', '/help-center/legal/payment'],
    ['https://hub.openframe.ai/faqs#faq-item-49', '/help-center/faqs#faq-item-49'],
    ['https://hub.openframe.ai/onboarding-guides/mac', '/help-center/onboarding-guides/detail?slug=mac'],
    [
      'https://www.flamingo.run/knowledge-base/openframe-cli/README.md',
      '/help-center/knowledge-base/openframe-cli/README.md',
    ],
    ['https://hub.openframe.ai/knowledge-base/cli/run%20tests.md', '/help-center/knowledge-base/cli/run%20tests.md'],
    ['https://www.opensec.ai/stories/nemesis-iis/', '/help-center/stories/detail?slug=nemesis-iis'],
    ['https://www.opensec.ai/stories?urgency=act-today', '/help-center/stories?urgency=act-today'],
    ['https://www.opensec.ai/cves/cve-2026-14457', '/help-center/stories/cve?id=CVE-2026-14457'],
  ])('opens %s in the app', (href, expected) => {
    expect(ownPage(href)).toBe(expected);
  });

  it.each([
    'https://www.flamingo.run',
    'https://www.flamingo.run/pricing',
    // Another site's FAQs are not the ones this app shows.
    'https://www.flamingo.run/faqs',
    'https://www.openmsp.ai/faqs',
    'https://hub.openframe.ai/case-studies/acme',
    'https://hub.openframe.ai/webinars/x',
    'https://www.flamingo.run/blog/openframe-vs-atera',
    'https://www.opensec.ai/developers',
    'https://www.opensec.ai/stories/rss.xml',
    'https://opensec.ai.evil.example/stories/nemesis-iis',
    'https://example.com/privacy-policy',
    '/payment-terms',
    '',
  ])('leaves %s alone', href => {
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

/** Every page folder of the Help Center, as the route it serves (`[...path]` and `[docType]` are one address each). */
function helpCenterPages(folder = join(__dirname), route = '/help-center'): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    if (entry.isFile()) return entry.name === 'page.tsx' ? [route] : [];
    return helpCenterPages(join(folder, entry.name), `${route}/${entry.name}`);
  });
}

it('every Help Center page is the route of a page of our sites', () => {
  // The address of each page on our sites. A new page fails here until it is declared in `openframeRoutes`.
  const addresses = [
    ...['/onboarding-guides', '/onboarding-guides/x', '/releases', '/releases/x', '/roadmap', '/faqs', '/tickets'],
    ...['/bug-fixes-and-enhancements', '/trust-center', '/knowledge-base', '/knowledge-base/a/b.md'],
    ...['/stories', '/stories/x', '/cves/CVE-2026-14457'],
    ...LEGAL_DOCUMENT_TYPES.map(docType => LEGAL_DOCUMENT_PATHS[docType]),
  ];
  const opened = new Set(addresses.map(path => ownPage(`https://hub.openframe.ai${path}`)?.split('?')[0]));
  const served = (page: string) => {
    const base = page.replace(/\/\[.*$/, '/');
    return [...opened].some(route => (base === page ? route === page : route?.startsWith(base)));
  };
  // The Help Center's own front page is no page of our sites.
  expect(helpCenterPages().filter(page => page !== '/help-center' && !served(page))).toEqual([]);
});
