/**
 * This is a person on the Users list: a button on each Left out row only, before the row's open column, that sends the
 * row's directory account and keeps the click off the row. Without Manage on Cloud tenants (RBAC) it is drawn disabled
 * with the reason.
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
}));

import type { UserRow } from './user-row-cells';
import { buildColumns, type LeftOutAction } from './users-table-columns';

const OPTIONS = { customers: [], statuses: [], licenses: [] };
const ROW: UserRow = { id: 'left-out:acc-9', name: 'Front desk', directoryAccountId: 'acc-9' };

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

function renderCell(action: LeftOutAction, row: UserRow = ROW) {
  const column = buildColumns(OPTIONS, true, true, action).find(each => each.id === 'thisIsAPerson');
  const cell = column?.cell as (context: { row: { original: UserRow } }) => ReactElement;
  act(() => root.render(cell({ row: { original: row } })));
  return container.querySelector('button') as HTMLButtonElement;
}

describe('buildColumns', () => {
  it('has This is a person on the Left out list only, before the open column', () => {
    const action: LeftOutAction = { markingIds: new Set(), onMark: () => {} };
    expect(buildColumns(OPTIONS, true, true).map(column => column.id)).not.toContain('thisIsAPerson');
    const ids = buildColumns(OPTIONS, true, true, action).map(column => column.id);
    expect(ids.slice(-2)).toEqual(['thisIsAPerson', 'open']);
  });

  it("sends the row's account, and the click stays on the button", () => {
    const onMark = vi.fn();
    const button = renderCell({ markingIds: new Set(), onMark });
    expect(button.textContent).toBe('This Is a Person');
    expect(button.closest('[data-no-row-click]')).toBeTruthy();

    act(() => button.click());
    expect(onMark).toHaveBeenCalledWith(ROW);
  });

  it('is disabled with the reason, and sends nothing, when the role lacks Manage on Cloud tenants', () => {
    const onMark = vi.fn();
    const requires = { met: false, reason: 'Needs Manage on Cloud tenants' };
    const button = renderCell({ markingIds: new Set(), onMark, requires });
    expect(button.disabled).toBe(true);
    act(() => button.click());
    expect(onMark).not.toHaveBeenCalled();
    act(() => (button.parentElement as HTMLElement).focus());
    expect(document.body.textContent).toContain('Needs Manage on Cloud tenants');
  });

  it('is drawn as before when the requirement is met', () => {
    const button = renderCell({ markingIds: new Set(), onMark: () => {}, requires: { met: true, reason: 'unused' } });
    expect(button.disabled).toBe(false);
    expect(button.parentElement?.getAttribute('tabindex')).toBeNull();
  });

  it("waits while the row's decision is on its way, and only that row", () => {
    expect(renderCell({ markingIds: new Set(['acc-9']), onMark: () => {} }).disabled).toBe(true);
    expect(renderCell({ markingIds: new Set(['acc-1']), onMark: () => {} }).disabled).toBe(false);
  });
});
