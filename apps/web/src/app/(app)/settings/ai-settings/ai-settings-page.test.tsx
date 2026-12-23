/**
 * Who opens Guardrails & AI Settings (RBAC, CU-17tkuw6b73x). An OSS tenant's page needs Settings View, and its edit
 * form by link (`?edit=true`) Settings Manage: it only changes the tenant's settings. On a SaaS tenant the address only
 * forwards, for anyone: the page it leads to asks for its own permission.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({ search: '', saas: false, held: new Set<string>(), replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(env.search),
  useRouter: () => ({ replace: env.replace }),
}));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => env.saas,
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => (env.held.has(permission) ? 'allowed' : 'denied'),
}));
vi.mock('@/app/(app)/settings/ai-settings/components/ai-settings-view', () => ({
  AiSettings: () => <p>AI settings page</p>,
}));

import AiSettingsPage from './page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  env.saas = false;
  env.replace.mockReset();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

/** Opens the address for a person holding `held`: the access message's title, or what the page draws. */
function open(search: string, held: string[]) {
  env.search = search;
  env.held = new Set(held);
  act(() => root.render(null));
  act(() => root.render(<AiSettingsPage />));
  return container.querySelector('h1')?.textContent ?? container.textContent;
}

describe('an OSS tenant', () => {
  it('needs Settings View', () => {
    expect(open('?tab=customer', ['DEVICES_VIEW'])).toBe('No access to Settings');
    expect(open('?tab=customer', ['SETTINGS_VIEW'])).toBe('AI settings page');
  });

  it('opens the edit form by link only with Settings Manage', () => {
    expect(open('?tab=customer&edit=true', ['SETTINGS_VIEW'])).toBe('Read-only access to Settings');
    expect(open('?tab=customer&edit=true', ['SETTINGS_VIEW', 'SETTINGS_MANAGE'])).toBe('AI settings page');
  });
});

describe('a SaaS tenant', () => {
  it('forwards an old address for anyone, Settings View or not', () => {
    env.saas = true;
    expect(open('?tab=device-guardrails&edit=true', ['REMOTE_SESSIONS_VIEW'])).not.toContain('No access');
    expect(env.replace).toHaveBeenCalledWith('/settings/device-guardrails?edit=true');
  });
});
