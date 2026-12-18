import { ok } from 'node:assert/strict';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { MemoryFactModal } from './memory-fact-modal';

const { create } = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock('../hooks/use-memory-mutations', () => ({
  useMemoryMutations: () => ({ create: { mutate: create }, update: {}, promote: {} }),
}));
vi.mock('./memory-history', () => ({ MemoryHistory: () => null }));
vi.mock('@/app/(app)/monitoring/profiles/use-profile-customers', () => ({
  useProfileCustomers: () => ({ options: [] }),
}));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({
    options: [{ value: 'org-2', label: 'Second customer' }],
    isLoading: false,
  }),
}));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= NoopResizeObserver;

it('closes the customer dropdown after adding a customer and submits both customer IDs', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(
        <MemoryFactModal
          mode="add"
          isOpen
          defaultOrganization={{ id: 'org-1', name: 'First customer' }}
          onClose={() => {}}
        />,
      );
    });

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    ok(dialog);
    const customerInput = dialog.querySelector<HTMLInputElement>('input[placeholder="Add More..."]');
    ok(customerInput);
    act(() => customerInput.focus());
    const option = document.querySelector<HTMLElement>('[role="option"]');
    ok(option);
    expect(option.textContent).toBe('Second customer');
    act(() => option.click());
    expect(document.querySelector('[role="listbox"]')).toBeNull();

    const rule = dialog.querySelector<HTMLTextAreaElement>('textarea');
    ok(rule);
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(rule, 'Patch on Sundays.');
      rule.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => dialog.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ scope: { kind: 'CUSTOMER', organizationIds: ['org-1', 'org-2'] } }),
      }),
      expect.anything(),
    );
  } finally {
    act(() => root.unmount());
    container.remove();
    create.mockClear();
  }
});

it('sends a Rule over 2,000 characters for server budget validation', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<MemoryFactModal mode="add" isOpen onClose={() => {}} />));
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const textarea = dialog?.querySelector<HTMLTextAreaElement>('textarea');
    ok(textarea);
    const text = 'Patch on Sundays. '.repeat(130).trim();
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(textarea, text);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => dialog?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ text }) }),
      expect.anything(),
    );
  } finally {
    act(() => root.unmount());
    container.remove();
    create.mockClear();
  }
});
