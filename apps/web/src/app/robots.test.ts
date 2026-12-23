import { getRewrittenUrl, unstable_getResponseFromNextConfig } from 'next/experimental/testing/server';
import { describe, expect, it } from 'vitest';
import configForPhase from '../../next.config.mjs';
import robots from './robots';

/** The file that answers /robots.txt instead of robots.ts; null when robots.ts answers. */
async function rewrittenTo(forwardedHost: string): Promise<string | null> {
  const nextConfig = await configForPhase('phase-production-server', { defaultConfig: {} });
  const response = await unstable_getResponseFromNextConfig({
    url: 'http://pod:3000/robots.txt',
    nextConfig,
    headers: { 'x-forwarded-host': forwardedHost },
  });
  const url = getRewrittenUrl(response);
  return url && new URL(url).pathname;
}

describe('robots.txt', () => {
  it('opens the sign-in pages on openframe.ai', async () => {
    expect(await rewrittenTo('openframe.ai')).toBe('/assets/openframe/sign-in-robots.txt');
    expect(await rewrittenTo('proxy.internal, openframe.ai')).toBe('/assets/openframe/sign-in-robots.txt');
  });

  it.each(['auth.openframe.ai', 'acme.openframe.ai', 'openframe.miami', 'qa.openframe.build', 'openframexai'])(
    'blocks everything on %s',
    async host => {
      expect(await rewrittenTo(host)).toBeNull();
      expect(robots()).toEqual({ rules: { userAgent: '*', disallow: '/' } });
    },
  );

  it('believes the host the gateway appended, not one the visitor sent', async () => {
    expect(await rewrittenTo('openframe.ai, auth.openframe.ai')).toBeNull();
  });
});
