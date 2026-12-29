/**
 * Which window a link that would open a new tab uses, per shell and width: the mobile shell drops new windows, a narrow
 * browser should not use one, and the desktop shell must always use one, or the remote page replaces the app.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShellKind } from '@/lib/platform';

const env = vi.hoisted(() => ({ shell: 'web' as ShellKind, wide: true }));

vi.mock('@/lib/platform', () => ({
  isMobileShell: () => env.shell === 'mobile',
  isDesktopShell: () => env.shell === 'desktop',
}));

import { useSameWindowLinks } from './use-same-window-links';

let root: Root;
const seen: { sameWindow?: boolean } = {};

function Probe() {
  const sameWindow = useSameWindowLinks();
  useEffect(() => {
    seen.sameWindow = sameWindow;
  });
  return null;
}

beforeEach(() => {
  window.matchMedia = () =>
    ({ matches: env.wide, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
});

describe('useSameWindowLinks', () => {
  it.each<{ shell: ShellKind; wide: boolean; sameWindow: boolean }>([
    { shell: 'web', wide: true, sameWindow: false },
    { shell: 'web', wide: false, sameWindow: true },
    { shell: 'mobile', wide: true, sameWindow: true },
    { shell: 'mobile', wide: false, sameWindow: true },
    { shell: 'desktop', wide: true, sameWindow: false },
    { shell: 'desktop', wide: false, sameWindow: false },
  ])('$shell, wide: $wide → same window: $sameWindow', ({ shell, wide, sameWindow }) => {
    env.shell = shell;
    env.wide = wide;
    act(() => root.render(<Probe />));
    expect(seen.sameWindow).toBe(sameWindow);
  });
});
