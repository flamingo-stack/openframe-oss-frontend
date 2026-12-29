/**
 * Add Contact: what it sends, the customer it is sent for, and what a landed or refused write does.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { commit, toast, markListChanged, push } = vi.hoisted(() => ({
  commit: vi.fn(),
  toast: vi.fn(),
  markListChanged: vi.fn(),
  push: vi.fn(),
}));

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useMutation: () => [commit, false],
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/list-refresh', () => ({ markListChanged }));

import { type AddContactOptions, useAddContactForm } from './use-add-contact-form';

let container: HTMLDivElement;
let root: Root;
let hook: ReturnType<typeof useAddContactForm> | null;
const onClose = vi.fn();
const onAdded = vi.fn();

function Harness(options: Omit<AddContactOptions, 'onClose'>) {
  const form = useAddContactForm({ ...options, onClose });
  useEffect(() => {
    hook = form;
  });
  return null;
}

async function add() {
  await act(async () => {
    hook?.handleAdd();
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

describe('useAddContactForm', () => {
  beforeEach(() => {
    hook = null;
    commit.mockReset();
    toast.mockReset();
    markListChanged.mockReset();
    push.mockReset();
    onClose.mockReset();
    onAdded.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("adds the contact at the Users tab's customer, its blank phone row left out", async () => {
    act(() => root.render(<Harness organizationId="org-1" />));
    act(() => hook?.form.setValue('name', 'Sam Okafor'));
    await add();
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit.mock.calls[0]?.[0].variables.input).toEqual({
      organizationId: 'org-1',
      displayName: 'Sam Okafor',
      jobTitle: undefined,
      email: undefined,
      phones: undefined,
      notes: undefined,
    });
  });

  it('asks for a name, and on /users for a customer, before anything is sent', async () => {
    act(() => root.render(<Harness />));
    await add();
    expect(commit).not.toHaveBeenCalled();
    expect(hook?.form.getFieldState('name').error?.message).toBe('Enter a name.');
    expect(hook?.form.getFieldState('customerId').error?.message).toBe('Pick a customer.');
  });

  it("closes the window, marks the Users list changed and opens the contact's page once the contact is added", async () => {
    act(() => root.render(<Harness organizationId="org-1" />));
    act(() => hook?.form.setValue('name', 'Sam Okafor'));
    await add();
    const profile = { id: 'profile-9', displayName: 'Sam Okafor', customers: [{ name: 'Acme Corp' }] };
    act(() => commit.mock.calls[0]?.[0].onCompleted({ createContact: { profile, userErrors: [] } }));
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledExactlyOnceWith('/users/details?id=profile-9');
    expect(toast).toHaveBeenCalledWith({
      title: 'Contact added',
      description: 'Sam Okafor is now a contact at Acme Corp.',
      variant: 'success',
    });
  });

  it('opens with the address it is given, and hands the new profile over instead of opening its page', async () => {
    act(() => root.render(<Harness organizationId="org-1" email="m.ortiz@northwind.co" onAdded={onAdded} />));
    act(() => hook?.form.setValue('name', 'Maria Ortiz'));
    await add();
    expect(commit.mock.calls[0]?.[0].variables.input).toMatchObject({ email: 'm.ortiz@northwind.co' });
    const profile = { id: 'profile-9', displayName: 'Maria Ortiz', customers: [{ name: 'Northwind Logistics' }] };
    act(() => commit.mock.calls[0]?.[0].onCompleted({ createContact: { profile, userErrors: [] } }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAdded).toHaveBeenCalledExactlyOnceWith('profile-9');
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps the window open with the refusal at its field', async () => {
    act(() => root.render(<Harness organizationId="org-1" onAdded={onAdded} />));
    act(() => hook?.form.setValue('name', 'Sam Okafor'));
    act(() => hook?.form.setValue('email', 'sam@acme.io'));
    await add();
    act(() =>
      commit.mock.calls[0]?.[0].onCompleted({
        createContact: { profile: null, userErrors: [{ code: 'EMAIL_TAKEN', message: '', field: 'email' }] },
      }),
    );
    expect(hook?.form.getFieldState('email').error?.message).toBe('This address already belongs to another person.');
    expect(onClose).not.toHaveBeenCalled();
    expect(onAdded).not.toHaveBeenCalled();
    expect(markListChanged).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});
