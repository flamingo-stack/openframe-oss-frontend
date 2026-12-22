/**
 * The Guardrails & AI Settings page's edit deep link (`?edit=true`, RBAC): edit mode only changes the tenant's
 * settings, so it opens only with Settings Manage; without it the link shows the read-only message and the page is not
 * mounted. Without the param the page needs nothing beyond the layout's Settings View.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const url = vi.hoisted(() => ({ search: '' }));
const access = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied', asked: [] as string[] }));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(url.search) }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => {
    access.asked.push(permission);
    return access.gate;
  },
}));
vi.mock('@/app/(app)/settings/ai-settings/components/ai-settings-view', () => ({
  AiSettings: () => <p>AI settings page</p>,
}));

import AiSettingsPage from './page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  access.asked = [];
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(search: string, gate: typeof access.gate) {
  url.search = search;
  access.gate = gate;
  act(() => root.render(<AiSettingsPage />));
  return container.textContent;
}

describe('AI settings page, ?edit=true (RBAC)', () => {
  it('without Settings Manage: the read-only message, not the editor', () => {
    expect(render('?tab=customer&edit=true', 'denied')).not.toContain('AI settings page');
    expect(access.asked).toContain('SETTINGS_MANAGE');
    expect(container.querySelector('h1')?.textContent).toBe('Read-only access to Settings');
  });

  it('with Settings Manage: the page, in its edit mode', () => {
    expect(render('?tab=customer&edit=true', 'allowed')).toBe('AI settings page');
  });

  it('without the param: the page, whatever Settings Manage answers', () => {
    expect(render('?tab=customer', 'denied')).toBe('AI settings page');
    expect(access.asked).toEqual([]);
  });
});
