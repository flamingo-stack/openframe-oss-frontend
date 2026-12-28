/**
 * Mingo's profile draft card (RBAC, CU-17tkuw6b73x): Edit in Form opens the new profile page, which needs Manage on
 * Devices, so without it the button is drawn disabled with the reason; Save Profile only asks Mingo, so it stays.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MingoProfileResult } from './profile-mingo-draft';

const denied = vi.hoisted(() => new Set<string>());
const push = vi.hoisted(() => vi.fn());

vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('./profile-draft-summary', () => ({ ProfileDraftSummary: () => null }));

import { MingoProfileCard } from './profile-mingo-card';

const result = { toolCallId: 'tool-1', value: { kind: 'mdm-profile-draft' } } as unknown as MingoProfileResult;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  denied.clear();
  push.mockClear();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function render() {
  act(() => root.render(<MingoProfileCard result={result} onRequestSave={vi.fn()} />));
  const button = (label: string) => {
    const element = [...container.querySelectorAll('button')].find(item => item.textContent === label);
    if (!element) throw new Error(`Missing ${label}`);
    return element;
  };
  return { save: button('Save Profile'), edit: button('Edit in Form') };
}

describe('MingoProfileCard', () => {
  it('opens the draft in the form with Manage on Devices', () => {
    const { edit } = render();
    act(() => edit.click());
    expect(push).toHaveBeenCalledWith('/monitoring/profiles/new');
  });

  it('disables Edit in Form with the reason without it, and keeps Save Profile', () => {
    denied.add('DEVICES_MANAGE');
    const { save, edit } = render();
    expect(edit.disabled).toBe(true);
    expect(edit.closest('span[tabindex="0"]')).not.toBeNull();
    act(() => edit.click());
    expect(push).not.toHaveBeenCalled();
    expect(save.disabled).toBe(false);
  });
});
