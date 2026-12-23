/**
 * A Memory row's ⋯ (RBAC, CU-17tkuw6b73x): without Manage on Mingo its writes (Edit, Make It a Rule, Forget, Delete,
 * Restore) are drawn disabled with the reason, and View History stays; with it, the menu is as before.
 */

import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import type { MemoryEntry } from '../api/memory-api';
import { MemoryActionsCell, type MemoryRowAction } from './memory-cells';

afterEach(unmountAll);

const NOTE = {
  id: 'fact-1',
  kind: 'NOTE',
  allowedActions: ['EDIT', 'PROMOTE', 'FORGET', 'DELETE'],
} as unknown as MemoryEntry;

/** Opens the row's menu the way a keyboard does, and returns its rows by label. */
function openMenu(container: HTMLElement): Map<string, Element> {
  const trigger = container.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
  act(() => {
    trigger?.focus();
    trigger?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  const rows = [...document.querySelectorAll('[role="menuitem"]')];
  return new Map(rows.map(row => [row.querySelector('span')?.textContent?.trim() ?? '', row]));
}

function renderCell(requires?: { met: boolean; reason: string }) {
  const onAction = vi.fn<(action: MemoryRowAction) => void>();
  const { container } = mount(
    <MemoryActionsCell entry={NOTE} canOpenSource={false} onAction={onAction} requires={requires} />,
  );
  return { rows: openMenu(container), onAction };
}

const label = (row: Element | undefined) => row?.textContent ?? '';

describe('MemoryActionsCell', () => {
  it('draws the writes disabled with the reason without Manage on Mingo, and keeps View History', () => {
    const { rows } = renderCell({ met: false, reason: 'Needs Manage on Mingo' });
    const writes = [...rows.entries()].filter(([name]) => name !== 'View History');
    expect(writes).toHaveLength(4);
    for (const [, row] of writes) {
      expect(row.getAttribute('aria-disabled')).toBe('true');
      expect(label(row)).toContain('Needs Manage on Mingo');
    }
    const history = [...rows.values()].find(row => label(row).includes('View History'));
    expect(history?.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('offers every write the server allows when the requirement is met', () => {
    const { rows, onAction } = renderCell({ met: true, reason: 'Needs Manage on Mingo' });
    const edit = [...rows.values()].find(row => label(row).startsWith('Edit'));
    expect(edit?.getAttribute('aria-disabled')).not.toBe('true');
    expect(label(edit)).not.toContain('Needs Manage on Mingo');
    act(() => (edit as HTMLElement).click());
    expect(onAction).toHaveBeenCalledWith('edit');
  });
});
