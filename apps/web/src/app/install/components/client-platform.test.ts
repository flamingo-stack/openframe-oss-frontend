/** Pins which installer the public page offers first, and when it sends the visitor to a computer instead. */

import { describe, expect, it } from 'vitest';
import { detectClientPlatform } from './client-platform';

const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('detectClientPlatform', () => {
  it('knows a Windows PC and a Mac', () => {
    expect(detectClientPlatform({ userAgent: WINDOWS, maxTouchPoints: 0 })).toBe('windows');
    expect(detectClientPlatform({ userAgent: MAC, maxTouchPoints: 0 })).toBe('macos');
  });

  it('takes an iPad, which reports itself as a Mac, for the tablet it is by its touch screen', () => {
    expect(detectClientPlatform({ userAgent: MAC, maxTouchPoints: 5 })).toBe('mobile');
  });

  it('knows phones by their user agent or by the browser saying so', () => {
    expect(detectClientPlatform({ userAgent: IPHONE, maxTouchPoints: 5 })).toBe('mobile');
    expect(detectClientPlatform({ userAgent: ANDROID, maxTouchPoints: 5 })).toBe('mobile');
    expect(detectClientPlatform({ userAgent: WINDOWS, userAgentData: { mobile: true } })).toBe('mobile');
  });

  it('runs no installer anywhere else', () => {
    expect(detectClientPlatform({ userAgent: LINUX, maxTouchPoints: 0 })).toBe('other');
  });
});
