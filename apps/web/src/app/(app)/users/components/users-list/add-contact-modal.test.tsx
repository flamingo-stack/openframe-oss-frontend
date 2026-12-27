/**
 * The Add Contact window (Figma "IAM" 1.2): its fields in the design's order, the Customer field on `/users` only, the
 * phone rows, and that it cannot be closed while the contact is saved.
 */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { stubTableBrowserApis } from '@/app/components/shared/table-grid-flag.fixtures';

const save = vi.hoisted(() => ({ commit: vi.fn(), inFlight: false }));
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useMutation: () => [save.commit, save.inFlight],
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }));
// The picker reads the customers; only its place in the form matters here.
vi.mock('@/app/(app)/cloud-tenant-management/components/tenant-form/customer-select', () => ({
  CustomerSelect: ({ label }: { label: string }) => <input aria-label={label} placeholder="Select Customer" />,
}));

import { AddContactModal } from './add-contact-modal';

stubTableBrowserApis();

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const button = (name: string) =>
  [...(dialog()?.querySelectorAll('button') ?? [])].find(
    each => each.textContent === name || each.getAttribute('aria-label') === name,
  );
/** The text fields in order: what each asks for. */
const placeholders = () =>
  [...(dialog()?.querySelectorAll<HTMLInputElement>('input, textarea') ?? [])]
    .map(field => field.placeholder)
    .filter(Boolean);
const phoneTypes = () =>
  [...(dialog()?.querySelectorAll('[role="combobox"][aria-label$="type"]') ?? [])].map(each => each.textContent);

async function open({ organizationId, onClose = () => {} }: { organizationId?: string; onClose?: () => void } = {}) {
  await act(async () => {
    mount(<AddContactModal organizationId={organizationId} onClose={onClose} />);
  });
}

beforeEach(() => {
  save.commit.mockReset();
  save.inFlight = false;
});
afterEach(unmountAll);

describe('AddContactModal', () => {
  it("asks for the fields in the design's order", async () => {
    await open();
    expect(placeholders()).toEqual([
      'Select Customer',
      'First and last name',
      'name@company.com',
      'Phone number',
      'Job title',
      'Add a note',
    ]);
    for (const label of ['Email (optional)', 'Phone (optional)', 'Type', 'Job Title (optional)', 'Notes (optional)']) {
      expect(dialog()?.textContent).toContain(label);
    }
  });

  it("does not ask for the customer on a customer's Users tab", async () => {
    await open({ organizationId: 'org-1' });
    expect(placeholders()[0]).toBe('First and last name');
  });

  it('adds Mobile phone rows, labels the first alone, and never removes the last', async () => {
    await open();
    expect(phoneTypes()).toEqual(['Mobile']);
    expect(button('Remove phone 1')).toBeUndefined();

    await act(async () => button('Add Phone')?.click());
    expect(phoneTypes()).toEqual(['Mobile', 'Mobile']);
    expect(dialog()?.textContent?.match(/Phone \(optional\)/g)).toHaveLength(1);

    await act(async () => button('Remove phone 1')?.click());
    expect(phoneTypes()).toEqual(['Mobile']);
    expect(dialog()?.textContent).toContain('Phone (optional)');
    expect(button('Remove phone 1')).toBeUndefined();
  });

  it('stops adding phones at the limit', async () => {
    await open();
    for (let rows = 1; rows < 10; rows += 1) await act(async () => button('Add Phone')?.click());
    expect(phoneTypes()).toHaveLength(10);
    expect(button('Add Phone')?.disabled).toBe(true);
  });

  it('closes on Cancel and on Escape, but not while the contact is saved', async () => {
    const onClose = vi.fn();
    const escape = () =>
      act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
    await open({ onClose });
    await act(async () => button('Cancel')?.click());
    await escape();
    expect(onClose).toHaveBeenCalledTimes(2);
    unmountAll();

    save.inFlight = true;
    await open({ onClose });
    expect(button('Cancel')?.disabled).toBe(true);
    await escape();
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
