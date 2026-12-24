import { describe, expect, it } from 'vitest';
import { opensecInAppHref } from './opensec-in-app-href';

describe('opensecInAppHref', () => {
  it.each([
    ['https://www.opensec.ai/stories/nemesis-iis', '/help-center/stories/detail?slug=nemesis-iis'],
    ['https://opensec.ai/stories/nemesis-iis/', '/help-center/stories/detail?slug=nemesis-iis'],
    [
      'https://www.opensec.ai/stories/nemesis-iis?utm_source=x#steps',
      '/help-center/stories/detail?slug=nemesis-iis#steps',
    ],
    ['https://www.opensec.ai/cves/CVE-2026-14457', '/help-center/stories/cve?id=CVE-2026-14457'],
    ['https://www.opensec.ai/cves/cve-2026-14457/', '/help-center/stories/cve?id=CVE-2026-14457'],
    ['https://www.opensec.ai/stories', '/help-center/stories'],
    ['https://www.opensec.ai/stories/?urgency=act-today', '/help-center/stories?urgency=act-today'],
  ])('opens %s in the app', (href, expected) => {
    expect(opensecInAppHref(href)).toBe(expected);
  });

  it.each([
    'https://www.opensec.ai',
    'https://www.opensec.ai/developers',
    'https://www.opensec.ai/leaderboard',
    'https://www.opensec.ai/stories/rss.xml',
    'https://www.opensec.ai/api/stories/nemesis-iis/pdf',
    'https://www.opensec.ai/stories/%E0%A4%A',
    'https://www.opensec.ai/cves/not-a-cve',
    'https://www.opensec.ai/cves',
    'https://www.flamingo.run/stories/nemesis-iis',
    'https://opensec.ai.evil.example/stories/nemesis-iis',
    '/stories/nemesis-iis',
    'mailto:hello@opensec.ai',
    '',
  ])('leaves %s alone', href => {
    expect(opensecInAppHref(href)).toBeNull();
  });
});
