/**
 * Every action on a tenant's details page changes the tenant, so each carries Cloud tenants Manage (RBAC): the page
 * actions (Edit Integration, Reconnect; main's pair in `v1/`) and every row of the "…" menu (Pause or Resume,
 * Reconnect, Disconnect, Delete). Unmet, the lib draws each disabled with the reason; met, as before. The menu is drawn
 * by the lib's `ActionsMenu`, the rows the page shows.
 */
import { ActionsMenu } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Main's details view sits beside a content file that declares `graphql` tags at module scope; nothing here reads them.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
}));

import { manageActions } from '../v1/tenant-detail/tenant-detail-view-v1';
import { editAction, reconnectAction, tenantMenuGroups } from './tenant-detail-actions';

const REASON = 'Needs Manage on Cloud tenants';
const UNMET = { met: false, reason: REASON };
const MET = { met: true, reason: REASON };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

/** The menu's rows as the lib draws them: label (with the reason line when disabled) and whether it is disabled. */
function menuRows(readable: boolean, requires?: typeof UNMET) {
  const groups = tenantMenuGroups({
    id: 't-1',
    readable,
    paused: false,
    onPause: vi.fn(),
    onResume: vi.fn(),
    busy: false,
    requires,
  });
  act(() => root.render(<ActionsMenu groups={groups} />));
  // A live link row is an anchor; every other row (and every disabled one) a `menuitem`.
  return [...container.querySelectorAll('[role="menuitem"], a[href]')].map(row => ({
    text: row.textContent ?? '',
    disabled: row.getAttribute('aria-disabled') === 'true',
  }));
}

describe('the details page "…" menu (Cloud tenants Manage)', () => {
  it.each([
    ['a readable tenant', true, ['Pause Sync', 'Reconnect', 'Disconnect', 'Delete connection']],
    ['an unreadable tenant', false, ['Reconnect', 'Delete connection']],
  ] as const)('without it, every row of %s is disabled with the reason', (_, readable, labels) => {
    const rows = menuRows(readable, UNMET);
    expect(rows).toHaveLength(labels.length);
    rows.forEach((row, index) => {
      expect(row.text).toContain(labels[index]);
      expect(row.text).toContain(REASON);
      expect(row.disabled).toBe(true);
    });
  });

  it('with it, every row is live and carries no reason', () => {
    const rows = menuRows(true, MET);
    expect(rows.map(row => row.disabled)).toEqual([false, false, false, false]);
    expect(rows.some(row => row.text.includes(REASON))).toBe(false);
  });
});

describe('the details page actions (Cloud tenants Manage)', () => {
  it('Edit Integration and Reconnect carry the requirement, so the lib draws them disabled with the reason', () => {
    expect(editAction('t-1', UNMET).requires).toBe(UNMET);
    expect(reconnectAction('t-1', UNMET).requires).toBe(UNMET);
    expect(manageActions('t-1', UNMET).map(action => [action.label, action.requires])).toEqual([
      ['Reconnect', UNMET],
      ['Edit Integration', UNMET],
    ]);
  });

  it('keep their links as before', () => {
    expect(editAction('t-1', MET).href).toBe('/cloud-tenant-management/edit?id=t-1');
    expect(reconnectAction('t-1', MET).href).toBe('/cloud-tenant-management/reconnect?id=t-1');
    expect(manageActions('t-1', MET).map(action => action.href)).toEqual([
      '/cloud-tenant-management/reconnect?id=t-1',
      '/cloud-tenant-management/edit?id=t-1',
    ]);
  });
});
