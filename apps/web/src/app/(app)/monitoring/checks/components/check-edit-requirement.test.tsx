/**
 * Changing a check needs Manage on Monitoring (RBAC, CU-17tkuw6b73x): with roles on, the switch and Add Exception are
 * drawn for everyone and disabled with the reason without it; with roles off only the Owner and Admins see them, as
 * before.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCheckEditAccess } from '../hooks/use-check-edit-access';
import type { Check } from '../utils/check-transform';
import { EnabledCell } from './checks-table-cells';
import { ExceptionsActions } from './exceptions-actions';

const gates = vi.hoisted(() => ({
  roles: 'on' as 'loading' | 'on' | 'off',
  admin: 'allowed' as 'loading' | 'allowed' | 'denied',
  met: true,
}));

vi.mock('@/app/hooks/use-permission-gate', () => ({
  useRolesGate: () => gates.roles,
  usePermissionOrAdminGate: () => gates.admin,
  usePermissionRequirement: (permission: string) => ({ met: gates.met, reason: `Needs ${permission}` }),
}));

const check = { id: 'c1', name: 'Battery is worn out', enabled: true, parameters: [] } as unknown as Check;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
  Object.assign(gates, { roles: 'on', admin: 'allowed', met: true });
});

afterEach(() => act(() => root.unmount()));

function Access() {
  const { shown, requires } = useCheckEditAccess();
  return <output data-shown={String(shown)} data-met={String(requires.met)} />;
}

function renderAccess() {
  act(() => root.render(<Access />));
  const output = container.querySelector('output') as HTMLOutputElement;
  return { shown: output.dataset.shown, met: output.dataset.met };
}

describe('useCheckEditAccess', () => {
  it('shows the edit controls to a reader with roles on, unmet without Manage on Monitoring', () => {
    Object.assign(gates, { admin: 'denied', met: false });
    expect(renderAccess()).toEqual({ shown: 'true', met: 'false' });
  });

  it('hides them from a non-admin with roles off, as before', () => {
    Object.assign(gates, { roles: 'off', admin: 'denied' });
    expect(renderAccess().shown).toBe('false');
  });
  it('shows them while the answer is pending, as before: hidden only on a definite no', () => {
    Object.assign(gates, { roles: 'loading', admin: 'loading' });
    expect(renderAccess().shown).toBe('true');
    Object.assign(gates, { roles: 'off', admin: 'loading' });
    expect(renderAccess().shown).toBe('true');
  });
});

describe('EnabledCell', () => {
  function renderCell(met: boolean, toggle: (enabled: boolean) => void) {
    const actions = {
      busy: false,
      requires: { met, reason: 'Needs Manage on Monitoring' },
      toggle,
      editDefault: vi.fn(),
      addOverride: vi.fn(),
    };
    act(() => root.render(<EnabledCell check={check} actions={actions} />));
    return container.querySelector('[role="switch"]') as HTMLButtonElement;
  }

  it('switches the check with Manage on Monitoring', () => {
    const toggle = vi.fn();
    const control = renderCell(true, toggle);
    act(() => control.click());
    expect(toggle).toHaveBeenCalledWith(false);
  });

  it('disables the switch with the reason without it', () => {
    const toggle = vi.fn();
    const control = renderCell(false, toggle);
    expect(control.disabled).toBe(true);
    act(() => control.click());
    expect(toggle).not.toHaveBeenCalled();
    expect(control.closest('span[tabindex="0"]')).not.toBeNull();
  });
});

describe('ExceptionsActions', () => {
  function renderActions(met: boolean, onDialog: () => void) {
    act(() =>
      root.render(
        <ExceptionsActions
          hasExceptions={false}
          onDialog={onDialog}
          requires={{ met, reason: 'Needs Manage on Monitoring' }}
        />,
      ),
    );
    const button = [...container.querySelectorAll('button')].find(element => element.textContent === 'Add Exception');
    if (!button) throw new Error('Missing Add Exception');
    return button;
  }

  it('opens Add Exception with Manage on Monitoring', () => {
    const onDialog = vi.fn();
    const button = renderActions(true, onDialog);
    act(() => button.click());
    expect(onDialog).toHaveBeenCalledWith({ kind: 'override', editing: null });
  });

  it('disables Add Exception with the reason without it', () => {
    const onDialog = vi.fn();
    const button = renderActions(false, onDialog);
    expect(button.disabled).toBe(true);
    expect(button.closest('span[tabindex="0"]')).not.toBeNull();
  });
});
