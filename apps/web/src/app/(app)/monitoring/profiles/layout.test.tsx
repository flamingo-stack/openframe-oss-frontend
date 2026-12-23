import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound } from 'next/navigation';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import WindowsMdmProfilesLayout from './layout';

// RBAC (CU-17tkuw6b73x): roles off, so every area this page reads is open, as before.
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: () => 'allowed',
  useHeldPermissions: () => 'all',
}));
vi.mock('next/navigation', () => ({ notFound: vi.fn() }));

/** The page under the layout: whether it is asked for its loading form (which reads nothing) or the live page. */
function ScopeProbe() {
  return <div>Profile form, {useLoadingScope() ? 'loading' : 'live'}</div>;
}

describe('WindowsMdmProfilesLayout', () => {
  afterEach(() => {
    useFeatureFlagsStore.getState().reset();
    window.__ENV = { NODE_ENV: 'test' };
    vi.clearAllMocks();
  });

  it('draws a direct route in its loading form until flags load, and leaves only its enabled state live', () => {
    window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' } as typeof window.__ENV;
    const container = document.createElement('div');
    const root = createRoot(container);
    try {
      act(() =>
        root.render(
          <WindowsMdmProfilesLayout>
            <ScopeProbe />
          </WindowsMdmProfilesLayout>,
        ),
      );
      expect(notFound).not.toHaveBeenCalled();
      expect(container.textContent).toBe('Profile form, loading');

      act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: false }]));
      expect(notFound).toHaveBeenCalled();
      expect(container.textContent).toBe('');

      act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]));
      expect(container.textContent).toBe('Profile form, live');
    } finally {
      act(() => root.unmount());
    }
  });
});
