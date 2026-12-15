/**
 * Not a person, in the user page's "…" menu: never offered for a contact (nor a person whose links were all unlinked
 * by hand, nor one already marked), asked before it is done, and the profile leaves the Users list with its accounts
 * under Left out.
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
    onConfirm,
  }: {
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => void;
  }) =>
    open ? (
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
        <button type="button" onClick={onConfirm}>
          confirm
        </button>
      </div>
    ) : null,
}));

import { canMarkNotAPerson, useMarkNotAPerson } from './use-mark-not-a-person';

let container: HTMLDivElement;
let root: Root;
let hook: ReturnType<typeof useMarkNotAPerson> | null;

function Harness({ markable }: { markable: boolean }) {
  const mark = useMarkNotAPerson({ id: 'p-1', name: 'Scanner Room' }, markable);
  useEffect(() => {
    hook = mark;
  });
  return <>{mark.confirmation}</>;
}

function confirm() {
  act(() => hook?.menuActions[0]?.items[0]?.onClick?.());
  act(() => container.querySelector('button')?.click());
}

describe('canMarkNotAPerson', () => {
  const link = (state: string) => ({ state });

  it('is not offered for a contact, which has no directory link', () => {
    expect(canMarkNotAPerson({ notAPerson: false, linkedAccounts: [] })).toBe(false);
  });

  it('is not offered when every link was unlinked by hand, nor twice', () => {
    expect(canMarkNotAPerson({ notAPerson: false, linkedAccounts: [link('UNLINKED')] })).toBe(false);
    expect(canMarkNotAPerson({ notAPerson: true, linkedAccounts: [link('ACTIVE')] })).toBe(false);
  });

  it('is offered for a person with a directory link, a gone one included', () => {
    expect(canMarkNotAPerson({ notAPerson: false, linkedAccounts: [link('UNLINKED'), link('GONE')] })).toBe(true);
  });
});

describe('useMarkNotAPerson', () => {
  beforeEach(() => {
    hook = null;
    commit.mockReset();
    toast.mockReset();
    markListChanged.mockReset();
    refreshProfile.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('offers nothing where it may not be offered', () => {
    act(() => root.render(<Harness markable={false} />));
    expect(hook?.menuActions).toEqual([]);
    expect(hook?.confirmation).toBeNull();
  });

  it('asks first, saying where the accounts go and where it is recorded', () => {
    act(() => root.render(<Harness markable />));
    expect(hook?.menuActions[0]?.items[0]).toMatchObject({ label: 'Not a Person' });
    expect(container.textContent).toBe('');

    act(() => hook?.menuActions[0]?.items[0]?.onClick?.());
    expect(container.textContent).toContain('Mark Scanner Room as not a person?');
    expect(container.textContent).toContain('leaves the Users list');
    expect(container.textContent).toContain('under Left out as marked not a person');
    expect(container.textContent).toContain('Recorded in Access changes with your name.');
    expect(commit).not.toHaveBeenCalled();
  });

  it('marks the profile, and the Users list reads again without it', () => {
    act(() => root.render(<Harness markable />));
    confirm();
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({ variables: { input: { id: 'p-1' } } }));

    act(() =>
      commit.mock.calls[0]?.[0].onCompleted({
        markProfileNotAPerson: { profile: { id: 'p-1' }, userErrors: [] },
      }),
    );
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Marked not a person', variant: 'success' }));
    expect(refreshProfile).not.toHaveBeenCalled();
  });

  it('shows the refusal and reads the person again', () => {
    act(() => root.render(<Harness markable />));
    confirm();
    act(() =>
      commit.mock.calls[0]?.[0].onCompleted({
        markProfileNotAPerson: { profile: null, userErrors: [{ code: 'NOT_A_CONTACT', message: '', field: null }] },
      }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'This cannot be done for this person.', variant: 'destructive' }),
    );
    expect(refreshProfile).toHaveBeenCalledWith('p-1');
  });
});
