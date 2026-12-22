import { notFound } from 'next/navigation';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import WindowsMdmProfilesLayout from './layout';

// RBAC (CU-17tkuw6b73x): roles off, so every area this page reads is open, as before.
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionGate: () => 'allowed',
  useHeldPermissions: () => 'all',
}));
vi.mock('next/navigation', () => ({ notFound: vi.fn() }));

describe('WindowsMdmProfilesLayout', () => {
  afterEach(() => {
    useFeatureFlagsStore.getState().reset();
    window.__ENV = { NODE_ENV: 'test' };
    vi.clearAllMocks();
  });

  it('holds a direct route until flags load and only mounts it when enabled', () => {
    window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' } as typeof window.__ENV;
    const container = document.createElement('div');
    const root = createRoot(container);
    try {
      act(() =>
        root.render(
          <WindowsMdmProfilesLayout>
            <div>Profile form</div>
          </WindowsMdmProfilesLayout>,
        ),
      );
      expect(notFound).not.toHaveBeenCalled();
      expect(container.textContent).toBe('');

      act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: false }]));
      expect(notFound).toHaveBeenCalled();
      expect(container.textContent).toBe('');

      act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]));
      expect(container.textContent).toContain('Profile form');
    } finally {
      act(() => root.unmount());
    }
  });
});
