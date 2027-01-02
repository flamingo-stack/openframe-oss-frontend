/**
 * Edit Profile's Save: only what changed goes out, against the record the form was seeded from; a refusal lands at the
 * field it names with the contract's words; a save that lands marks the Users list changed and leaves the form.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { commit, toast, markListChanged, leavePage } = vi.hoisted(() => ({
  commit: vi.fn(),
  toast: vi.fn(),
  markListChanged: vi.fn(),
  leavePage: vi.fn(),
}));

// `readInlineData` hands the node back: the fixture's profiles carry the nested fragments' fields flat.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
  useMutation: () => [commit, false],
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
vi.mock('@/lib/list-refresh', () => ({ markListChanged }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/navigation', async importOriginal => ({
  ...(await importOriginal<object>()),
  leavePage,
}));

import { contactRecord, syncedRecord } from './__tests__/profile-edit-fixtures';
import type { ProfileEditRecord } from './profile-edit-form';
import { useProfileEditForm } from './use-profile-edit-form';

let container: HTMLDivElement;
let root: Root;
let hook: ReturnType<typeof useProfileEditForm> | null;

function Harness({ record }: { record: ProfileEditRecord | null }) {
  const edit = useProfileEditForm(record);
  useEffect(() => {
    hook = edit;
  });
  return null;
}

describe('useProfileEditForm, Save', () => {
  beforeEach(() => {
    hook = null;
    commit.mockReset();
    toast.mockReset();
    markListChanged.mockReset();
    leavePage.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  async function changeEmailAndSave() {
    act(() => root.render(<Harness record={contactRecord()} />));
    act(() => hook?.form.setValue('email', 'sam@globex.io', { shouldDirty: true }));
    await act(async () => hook?.handleSave());
    await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
  }

  it('sends only what changed, against the seeded record when a refetch lands after the first keystroke', async () => {
    act(() => root.render(<Harness record={contactRecord()} />));
    act(() => hook?.form.setValue('jobTitle', 'Head of Office', { shouldDirty: true }));
    // Renamed meanwhile: the dirty form keeps showing the name it was seeded with, and Save leaves it alone.
    act(() => root.render(<Harness record={contactRecord({ displayName: 'Samuel Okafor' })} />));
    expect(hook?.form.getValues('name')).toBe('Sam Okafor');

    await act(async () => hook?.handleSave());
    await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(commit.mock.calls[0]?.[0].variables.input).toEqual({ id: 'profile-1', jobTitle: 'Head of Office' });
  });

  it('leaves without a write when nothing changed', async () => {
    act(() => root.render(<Harness record={contactRecord()} />));
    await act(async () => {
      hook?.handleSave();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(commit).not.toHaveBeenCalled();
    expect(leavePage).toHaveBeenCalledTimes(1);
  });

  it('marks the Users list changed and leaves once the save lands', async () => {
    await changeEmailAndSave();
    act(() => commit.mock.calls[0]?.[0].onCompleted({ updateProfile: { profile: {}, userErrors: [] } }));
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Profile updated', variant: 'success' }));
    expect(leavePage).toHaveBeenCalledWith(expect.anything(), '/users/details?id=profile-1');
  });

  it('puts a refusal at the field it names, stays on the form and leaves the list alone', async () => {
    await changeEmailAndSave();
    act(() =>
      commit.mock.calls[0]?.[0].onCompleted({
        updateProfile: {
          profile: null,
          userErrors: [{ code: 'EMAIL_TAKEN', message: 'Email taken', field: 'email' }],
        },
      }),
    );
    expect(hook?.form.getFieldState('email').error?.message).toBe('This address already belongs to another person.');
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Could not save the profile', variant: 'destructive' }),
    );
    expect(markListChanged).not.toHaveBeenCalled();
    expect(leavePage).not.toHaveBeenCalled();
  });

  it("names the person's directory when the backend refuses a field it owns", async () => {
    act(() => root.render(<Harness record={syncedRecord()} />));
    act(() => hook?.form.setValue('notes', 'Front desk', { shouldDirty: true }));
    await act(async () => hook?.handleSave());
    await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    act(() =>
      commit.mock.calls[0]?.[0].onCompleted({
        updateProfile: { profile: null, userErrors: [{ code: 'FIELD_NOT_EDITABLE', message: '', field: 'notes' }] },
      }),
    );
    expect(hook?.form.getFieldState('notes').error?.message).toBe('This comes from Microsoft 365. Change it there.');
  });

  it('refuses to save a contact left with no customer before anything is sent', async () => {
    act(() => root.render(<Harness record={contactRecord()} />));
    act(() => hook?.form.setValue('handCustomers', [], { shouldDirty: true }));
    await act(async () => {
      hook?.handleSave();
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(commit).not.toHaveBeenCalled();
    expect(hook?.form.getFieldState('handCustomers').error?.message).toBe('A person needs at least one customer.');
  });
});
