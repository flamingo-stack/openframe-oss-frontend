/**
 * The page gate of an area (RBAC, CU-17tkuw6b73x): an area's pages for someone with its View, an access message for
 * anyone else (never an error), and nothing while the answer is pending, so the page's refused reads are never sent.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AreaGate } from './area-gate';

const access = vi.hoisted(() => ({ gate: 'loading' as 'loading' | 'allowed' | 'denied', asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionGate: (permission: string) => {
    access.asked.push(permission);
    return access.gate;
  },
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  access.asked = [];
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function renderGate(gate: typeof access.gate) {
  access.gate = gate;
  act(() =>
    root.render(
      <AreaGate permission="DEVICES_VIEW">
        <p>Devices page</p>
      </AreaGate>,
    ),
  );
}

describe('AreaGate', () => {
  it('mounts nothing while the answer is pending', () => {
    renderGate('loading');
    expect(access.asked).toContain('DEVICES_VIEW');
    expect(container.textContent).toBe('');
  });

  it('shows the area to someone with its View', () => {
    renderGate('allowed');
    expect(container.textContent).toBe('Devices page');
  });

  it('shows an access message naming the area and the level, not the page', () => {
    renderGate('denied');
    expect(container.textContent).not.toContain('Devices page');
    expect(container.querySelector('h1')?.textContent).toBe('No access to Devices');
    expect(container.textContent).toContain('Your role does not include View on Devices. Ask your administrator');
    expect(container.querySelector('a')?.textContent).toBe('Go to home');
  });
});
