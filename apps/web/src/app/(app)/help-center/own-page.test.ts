/**
 * An address of a page this app has too opens here, whoever wrote it (a cited website page, a link in an answer or in a
 * document); any other keeps its own site. Asked by the lib's link decision (`navigation.ownPage`).
 */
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
    ['https://www.flamingo.run/releases/v1-5-81?utm_source=x#notes', '/help-center/releases/detail?slug=v1-5-81#notes'],
    ['https://hub.openframe.ai/onboarding-guides/mac', '/help-center/onboarding-guides/detail?slug=mac'],
    [
      'https://www.flamingo.run/knowledge-base/openframe-cli/README.md',
      '/help-center/knowledge-base/openframe-cli/README.md',
    ],
    ['https://www.opensec.ai/stories/nemesis-iis/', '/help-center/stories/detail?slug=nemesis-iis'],
    ['https://www.opensec.ai/stories?urgency=act-today', '/help-center/stories?urgency=act-today'],
    ['https://www.opensec.ai/cves/cve-2026-14457', '/help-center/stories/cve?id=CVE-2026-14457'],
  ])('opens %s in the app', (href, expected) => {
    expect(ownPage(href)).toBe(expected);
  });

  it.each([
    'https://www.flamingo.run',
    'https://www.flamingo.run/pricing',
    'https://www.flamingo.run/faqs',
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
