/**
 * Settings › Device Guardrails (CU-17tkuw6h6ep): the Settings card's Device Guardrails tab with no tab rail, its own
 * heading and line, a Back to Settings and the header's trail ending on it, and the policy form behind Edit Settings
 * or `?edit=true`, saved through Save Settings. While the flag that shows the page is read, the policy waits in its
 * loading state and the actions are disabled. The tab is a stub that shows whether it is in edit mode and whether it
 * is in a loading scope, and holds the form Save Settings submits.
 */

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';

const url = vi.hoisted(() => ({ search: '' }));
const safeBack = vi.hoisted(() => vi.fn());

vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/settings/device-guardrails',
  useSearchParams: () => new URLSearchParams(url.search),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => safeBack }));
// Who may see and change this is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/app/(app)/settings/ai-settings/components/device-guardrails/device-guardrails-tab', () => ({
  DEVICE_GUARDRAILS_FORM_ID: 'device-guardrails-form',
  DeviceGuardrailsTab: ({ isEditMode, onSaved }: { isEditMode: boolean; onSaved: () => void }) => {
    const loading = useLoadingScope();
    return (
      <form
        id="device-guardrails-form"
        data-testid="device-guardrails"
        onSubmit={event => {
          event.preventDefault();
          onSaved();
        }}
      >
        policy{isEditMode ? ' editing' : ''}
        {loading ? ' loading' : ''}
      </form>
    );
  },
}));

import { DeviceGuardrailsView } from './device-guardrails-view';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(search = '', loading = false) {
  url.search = search;
  act(() => root.render(<DeviceGuardrailsView loading={loading} />));
}

const shown = () => container.querySelector('[data-testid="device-guardrails"]')?.textContent;
const button = (label: string) => [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === label);

describe('Settings › Device Guardrails', () => {
  it('is headed Device Guardrails, with its line, and shows the policy with no tab rail', () => {
    render();
    expect(container.querySelector('h1')?.textContent).toBe('Device Guardrails');
    expect(container.querySelector('header p')?.textContent).toBe(
      'Whether the person at a device must approve remote access, by default for every customer.',
    );
    expect(shown()).toBe('policy');
    expect(container.querySelector('[role="tablist"]')).toBeNull();
  });

  it('goes back to Settings, and hands the header its title: Settings / Device Guardrails', () => {
    safeBack.mockClear();
    render();
    act(() => button('Back')?.click());
    expect(safeBack).toHaveBeenCalledOnce();

    act(() =>
      root.render(
        <InColumn>
          <DeviceGuardrailsView />
        </InColumn>,
      ),
    );
    expect(readCrumbs(container)).toEqual({ title: 'Device Guardrails', titleLoading: false, parents: [] });
  });

  it('opens the form from Edit Settings, and saves it through Save Settings', () => {
    render();
    act(() => button('Edit Settings')?.click());
    expect(shown()).toBe('policy editing');
    act(() => button('Save Settings')?.click());
    expect(shown()).toBe('policy');
  });

  it('opens the form at once from `?edit=true`', () => {
    render('edit=true');
    expect(shown()).toBe('policy editing');
  });

  it('while the flag is read: the policy in its loading state, Edit Settings disabled', () => {
    render('', true);
    expect(shown()).toBe('policy loading');
    expect(button('Edit Settings')?.disabled).toBe(true);
    render('', false);
    expect(shown()).toBe('policy');
    expect(button('Edit Settings')?.disabled).toBe(false);
  });
});
