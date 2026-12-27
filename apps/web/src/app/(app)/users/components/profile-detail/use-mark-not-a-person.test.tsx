/**
 * Not a person, in the user page's "…" menu: never offered for a contact (nor a person whose links were all unlinked
 * by hand, nor one already marked), asked before it is done, and the profile leaves the Users list with its accounts
 * under Left out.
 */

import { act, type ReactNode, useEffect } from 'react';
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
    extraContent,
    onConfirm,
  }: {
    open: boolean;
    title: string;
    description: string;
    extraContent: ReactNode;
    onConfirm: () => void;
  }) =>
    open ? (
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
        {extraContent}
        <button type="button" onClick={onConfirm}>
          confirm
        </button>
      </div>
    ) : null,
}));

import { THIS_IS_A_PERSON_LABEL } from '../users-list/use-mark-account-as-person';
import { canMarkNotAPerson, notAPersonDescription, notAPersonNote, useMarkNotAPerson } from './use-mark-not-a-person';

let container: HTMLDivElement;
let root: Root;
let hook: ReturnType<typeof useMarkNotAPerson> | null;

const SCANNER = {
  id: 'p-1',
  name: 'Scanner Room',
  linkedAccounts: [{ system: 'MICROSOFT_365', state: 'ACTIVE' }],
  devices: [{ machine: { machineId: 'm-1', nickname: null, displayName: 'NW-LT-0455' } }],
};

function Harness({ markable }: { markable: boolean }) {
  const mark = useMarkNotAPerson(SCANNER, markable);
  useEffect(() => {
    hook = mark;
  });
  return <>{mark.confirmation}</>;
}

function confirm() {
  act(() => hook?.menuItems[0]?.onClick?.());
  act(() => container.querySelector('button')?.click());
}

describe('canMarkNotAPerson', () => {
  it('is not offered for a contact, which has no directory link', () => {
    expect(canMarkNotAPerson(false, [])).toBe(false);
  });

  it('is not offered when every link was unlinked by hand, nor twice', () => {
    expect(canMarkNotAPerson(false, ['UNLINKED'])).toBe(false);
    expect(canMarkNotAPerson(true, ['ACTIVE'])).toBe(false);
  });

  it('is offered for a person with a directory link, a gone one included', () => {
    expect(canMarkNotAPerson(false, ['UNLINKED', 'GONE'])).toBe(true);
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
    expect(hook?.menuItems).toEqual([]);
    expect(hook?.confirmation).toBeNull();
  });

  it('asks first, saying where the account goes, what the device loses and how to undo it (3.11)', () => {
    act(() => root.render(<Harness markable />));
    expect(hook?.menuItems[0]).toMatchObject({ label: 'Mark as Not a Person' });
    expect(container.textContent).toBe('');

    act(() => hook?.menuItems[0]?.onClick?.());
    expect(container.querySelector('h2')?.textContent).toBe('Mark as Not a Person');
    expect(container.textContent).toContain(
      'Scanner Room leaves Users, and its Microsoft 365 account moves to Left out.',
    );
    expect(container.textContent).toContain('NW-LT-0455 will have no primary user.');
    expect(container.textContent).toContain(`To undo, open Left out and use “${THIS_IS_A_PERSON_LABEL}” on its row.`);
    expect(commit).not.toHaveBeenCalled();
  });

  it('says only what is true for a person with two directories, many devices, or no account left', () => {
    expect(notAPersonDescription('Scanner Room', ['MICROSOFT_365', 'GOOGLE_WORKSPACE'])).toBe(
      'Scanner Room leaves Users, and its Microsoft 365 and Google Workspace accounts move to Left out.',
    );
    expect(notAPersonDescription('Scanner Room', [])).toBe('Scanner Room leaves Users.');
    expect(notAPersonNote(['A', 'B', 'C'], false)).toBe('A and 2 more devices will have no primary user.');
    expect(notAPersonNote(['A', 'B'], false)).toBe('A and B will have no primary user.');
    expect(notAPersonNote([], false)).toBe('');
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
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Marked as not a person', variant: 'success' }),
    );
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
      expect.objectContaining({
        description: "You can't do this for this person. Refresh the page.",
        variant: 'destructive',
      }),
    );
    expect(refreshProfile).toHaveBeenCalledWith('p-1');
  });
});
