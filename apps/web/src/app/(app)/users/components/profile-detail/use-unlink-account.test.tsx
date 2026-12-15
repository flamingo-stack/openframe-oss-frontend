/**
 * Unlink, on a linked account (F22, F130): asked first, naming what is dropped and where it is recorded; afterwards the
 * account is under Left out as unlinked and the person stays on the Users list. A link someone else already unlinked
 * reads as already decided, and the person is read again.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { commit, toast, markListChanged, refreshProfile } = vi.hoisted(() => ({
  commit: vi.fn(),
  toast: vi.fn(),
  markListChanged: vi.fn(),
  refreshProfile: vi.fn(),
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
vi.mock('@/lib/list-refresh', () => ({ markListChanged }));
vi.mock('./use-refresh-profile', () => ({ useRefreshProfile: () => refreshProfile }));
vi.mock('@/app/components/shared/confirm-dialog', () => ({
  ConfirmDialog: ({
    open,
    title,
    description,
    confirmLabel,
    onConfirm,
  }: {
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  }) =>
    open ? (
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
        <button type="button" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    ) : null,
}));

import { canUnlink, type UnlinkTarget, useUnlinkAccount } from './use-unlink-account';

const TARGET: UnlinkTarget = { linkedAccountId: 'link-4', system: 'MICROSOFT_365', signInName: 'priya@acme.example' };

let container: HTMLDivElement;
let root: Root;
let hook: ReturnType<typeof useUnlinkAccount> | null;

function Harness() {
  const unlink = useUnlinkAccount({ id: 'p-1', name: 'Priya Shah' });
  useEffect(() => {
    hook = unlink;
  });
  return <>{unlink.confirmation}</>;
}

function confirm() {
  act(() => hook?.requestUnlink(TARGET));
  act(() => container.querySelector('button')?.click());
}

describe('canUnlink', () => {
  it('is offered on a link not unlinked yet, of a person not marked Not a person', () => {
    expect(canUnlink({ notAPerson: false }, { state: 'ACTIVE' })).toBe(true);
    expect(canUnlink({ notAPerson: false }, { state: 'GONE' })).toBe(true);
    expect(canUnlink({ notAPerson: false }, { state: 'UNLINKED' })).toBe(false);
    expect(canUnlink({ notAPerson: true }, { state: 'ACTIVE' })).toBe(false);
  });
});

describe('useUnlinkAccount', () => {
  beforeEach(() => {
    hook = null;
    commit.mockReset();
    toast.mockReset();
    markListChanged.mockReset();
    refreshProfile.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<Harness />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('asks first, naming what is dropped, where the account goes and where it is recorded', () => {
    expect(container.textContent).toBe('');
    act(() => hook?.requestUnlink(TARGET));

    const text = container.textContent ?? '';
    expect(text).toContain('Unlink Microsoft 365 from Priya Shah?');
    expect(text).toContain('The Microsoft 365 account priya@acme.example stays in Microsoft 365.');
    expect(text).toContain('drops its link to Priya Shah and the stored key');
    expect(text).toContain('under Left out as unlinked by hand');
    expect(text).toContain('Priya Shah stays on the Users list.');
    expect(text).toContain('Recorded in Access changes with your name.');
    expect(commit).not.toHaveBeenCalled();
  });

  it('unlinks the account, and the lists read again: the account under Left out, the person still listed', () => {
    confirm();
    expect(commit).toHaveBeenCalledWith(
      expect.objectContaining({ variables: { input: { linkedAccountId: 'link-4' } } }),
    );

    act(() =>
      commit.mock.calls[0]?.[0].onCompleted({ unlinkDirectoryAccount: { profile: { id: 'p-1' }, userErrors: [] } }),
    );
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(toast).toHaveBeenCalledWith({
      title: 'Account unlinked',
      description: 'The Microsoft 365 account is under Left out now. Priya Shah stays on the Users list.',
      variant: 'success',
    });
    expect(container.textContent).toBe('');
  });

  it('reads a link someone else unlinked as already decided, and reads the person again', () => {
    confirm();
    act(() =>
      commit.mock.calls[0]?.[0].onCompleted({
        unlinkDirectoryAccount: {
          profile: null,
          userErrors: [{ code: 'LINKED_ACCOUNT_NOT_FOUND', message: '', field: null }],
        },
      }),
    );
    expect(toast).toHaveBeenCalledWith({
      title: 'Already decided',
      description: 'This link no longer exists.',
      variant: 'info',
    });
    expect(refreshProfile).toHaveBeenCalledWith('p-1');
  });
});
