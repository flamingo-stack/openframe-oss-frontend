/**
 * Remove Contact: offered on a contact only, asked before it is done, and the page leaves for the list once the
 * person is gone.
 */

import { act, type ReactNode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { commit, toast, markListChanged, replace, refreshProfile } = vi.hoisted(() => ({
  commit: vi.fn(),
  toast: vi.fn(),
  markListChanged: vi.fn(),
  replace: vi.fn(),
  refreshProfile: vi.fn(),
}));

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useMutation: () => [commit, false],
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace }) }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
vi.mock('@/lib/list-refresh', () => ({ markListChanged }));
vi.mock('./use-refresh-profile', () => ({ useRefreshProfile: () => refreshProfile }));
vi.mock('@/app/components/shared/confirm-dialog', () => ({
  ConfirmDialog: ({
    open,
    description,
    extraContent,
    onConfirm,
  }: {
    open: boolean;
    description: string;
    extraContent: ReactNode;
    onConfirm: () => void;
  }) =>
    open ? (
      <div>
        <p>{description}</p>
        {extraContent}
        <button type="button" onClick={onConfirm}>
          confirm
        </button>
      </div>
    ) : null,
}));

import { useRemoveContact } from './use-remove-contact';

let container: HTMLDivElement;
let root: Root;
let hook: ReturnType<typeof useRemoveContact> | null;

function Harness({ removable }: { removable: boolean }) {
  const remove = useRemoveContact({ id: 'profile-1', name: 'Sam Okafor' }, removable);
  useEffect(() => {
    hook = remove;
  });
  return <>{remove.confirmation}</>;
}

function confirm() {
  act(() => hook?.menuItems[0]?.onClick?.());
  const button = container.querySelector('button');
  act(() => button?.click());
}

describe('useRemoveContact', () => {
  beforeEach(() => {
    hook = null;
    commit.mockReset();
    toast.mockReset();
    markListChanged.mockReset();
    replace.mockReset();
    refreshProfile.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('offers nothing for a person with a directory link', () => {
    act(() => root.render(<Harness removable={false} />));
    expect(hook?.menuItems).toEqual([]);
    expect(hook?.confirmation).toBeNull();
  });

  it('asks first, then removes the contact and leaves for the list', () => {
    act(() => root.render(<Harness removable />));
    expect(hook?.menuItems[0]).toMatchObject({ label: 'Remove Contact', danger: true });
    expect(container.querySelector('button')).toBeNull();

    act(() => hook?.menuItems[0]?.onClick?.());
    expect(container.textContent).toContain(
      "Sam Okafor is removed from Users and can't be picked as a requester. You can't undo this.",
    );
    expect(container.textContent).toContain("Tickets keep the contact's name and first phone.");
    act(() => container.querySelector('button')?.click());
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({ variables: { input: { id: 'profile-1' } } }));
    act(() => commit.mock.calls[0]?.[0].onCompleted({ removeContact: { removedId: 'profile-1', userErrors: [] } }));
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(replace).toHaveBeenCalledWith('/users');
    expect(refreshProfile).not.toHaveBeenCalled();
  });

  it('says why and reads the person again when the backend refuses', () => {
    act(() => root.render(<Harness removable />));
    confirm();
    act(() =>
      commit.mock.calls[0]?.[0].onCompleted({
        removeContact: { removedId: null, userErrors: [{ code: 'NOT_A_CONTACT', message: '', field: null }] },
      }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "You can't do this for this person. Refresh the page.",
        variant: 'destructive',
      }),
    );
    expect(refreshProfile).toHaveBeenCalledWith('profile-1');
    expect(replace).not.toHaveBeenCalled();
    expect(markListChanged).not.toHaveBeenCalled();
  });
});
