/**
 * The page's Edit and Save (RBAC): every tab saves the tenant's settings, which the backend guards with Settings
 * Manage, so both carry that requirement for the layout to draw.
 */
import type { PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';

const access = vi.hoisted(() => ({ manage: true, asked: [] as string[] }));
/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => {
    access.asked.push(permission);
    return { met: access.manage, reason: 'Needs Manage on Settings' };
  },
}));

import { useAiSettingsActions } from './ai-settings-actions';

let container: HTMLDivElement;
let root: Root;
let seen: PageActionButton[] = [];

function Probe({ isEditMode, needsEveryCustomer }: { isEditMode: boolean; needsEveryCustomer?: boolean }) {
  const actions = useAiSettingsActions({ isEditMode, onEdit: () => {}, onSave: () => {}, needsEveryCustomer });
  useEffect(() => {
    seen = actions;
  });
  return null;
}

beforeEach(() => {
  access.manage = true;
  access.asked = [];
  customers.limit = 'every';
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

const render = (isEditMode: boolean, needsEveryCustomer?: boolean) =>
  act(() => root.render(<Probe isEditMode={isEditMode} needsEveryCustomer={needsEveryCustomer} />));

describe('useAiSettingsActions', () => {
  it('asks for Settings Manage, and with it Edit carries a met requirement', () => {
    render(false);
    expect(access.asked).toContain('SETTINGS_MANAGE');
    expect(seen.map(action => [action.label, action.requires?.met])).toEqual([['Edit Settings', true]]);
  });

  it('without it: Edit carries the unmet requirement and its reason', () => {
    access.manage = false;
    render(false);
    expect(seen[0]?.requires).toEqual({ met: false, reason: 'Needs Manage on Settings' });
  });

  it('without it, in edit mode: Save carries it too', () => {
    access.manage = false;
    render(true);
    expect(seen.map(action => [action.label, action.requires?.met])).toEqual([['Save Settings', false]]);
  });

  it("a tab of every customer's defaults is closed to a person limited to some of them, the other tabs are not", () => {
    customers.limit = 'limited';
    render(false, true);
    expect(seen[0]?.requires).toEqual({ met: false, reason: 'Needs access to every customer' });
    render(false);
    expect(seen[0]?.requires?.met).toBe(true);
    customers.limit = 'every';
    render(false, true);
    expect(seen[0]?.requires?.met).toBe(true);
  });
});
