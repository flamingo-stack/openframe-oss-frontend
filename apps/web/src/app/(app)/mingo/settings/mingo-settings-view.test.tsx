/**
 * Mingo › Settings (CU-17tkuw6h6em): Fae's guardrails with no tab rail, its own heading and line, no Back, and the
 * guardrails form behind Edit Settings or `?edit=true`, saved through Save Settings. The guardrails view is a stub that
 * shows whether it is in edit mode and holds the form Save Settings submits.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const url = vi.hoisted(() => ({ search: '' }));

vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/mingo/settings',
  useSearchParams: () => new URLSearchParams(url.search),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
// Who may see and change this is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/app/(app)/settings/ai-settings/components/guardrails/guardrails-tab', () => ({
  GUARDRAILS_FORM_ID: 'guardrails-form',
  GuardrailsTab: ({ isEditMode, onSaved }: { isEditMode: boolean; onSaved: () => void }) => (
    <form
      id="guardrails-form"
      data-testid="guardrails"
      onSubmit={event => {
        event.preventDefault();
        onSaved();
      }}
    >
      guardrails{isEditMode ? ' editing' : ''}
    </form>
  ),
}));

import { MingoSettingsView } from './mingo-settings-view';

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

function render(search = '') {
  url.search = search;
  act(() => root.render(<MingoSettingsView />));
}

const shown = () => container.querySelector('[data-testid="guardrails"]')?.textContent;
const buttons = () => [...container.querySelectorAll('button')].map(b => b.textContent?.trim());
const button = (label: string) => [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === label);

describe('Mingo › Settings', () => {
  it("is headed Settings, with its line, and shows Fae's guardrails with no tab rail and no Back", () => {
    render();
    expect(container.querySelector('h1')?.textContent).toBe('Settings');
    expect(container.querySelector('header p')?.textContent).toBe(
      'What Fae may do for your customers’ people, by default.',
    );
    expect(shown()).toBe('guardrails');
    // Below md Edit Settings is also an icon button, with no text.
    expect(new Set(buttons().filter(Boolean))).toEqual(new Set(['Edit Settings']));
  });

  it('opens the form from Edit Settings, and saves it through Save Settings', () => {
    render();
    act(() => button('Edit Settings')?.click());
    expect(shown()).toBe('guardrails editing');
    act(() => button('Save Settings')?.click());
    expect(shown()).toBe('guardrails');
  });

  it('opens the form at once from `?edit=true`', () => {
    render('edit=true');
    expect(shown()).toBe('guardrails editing');
  });
});
