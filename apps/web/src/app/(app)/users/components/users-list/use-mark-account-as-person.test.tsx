/**
 * Move to Users, on a Left out row: the account becomes a person on the Users list (a new profile, or one that
 * already existed, named in the toast with its customer), and the lists read again so the row leaves Left out. An account someone else
 * just decided reads as already decided.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { commit, toast, markListChanged } = vi.hoisted(() => ({
  commit: vi.fn(),
  toast: vi.fn(),
  markListChanged: vi.fn(),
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

import { useMarkAccountAsPerson } from './use-mark-account-as-person';

let container: HTMLDivElement;
let root: Root;
let hook: ReturnType<typeof useMarkAccountAsPerson> | null;

const onAnswered = vi.fn();

function Harness() {
  const mark = useMarkAccountAsPerson(onAnswered);
  useEffect(() => {
    hook = mark;
  });
  return null;
}

const ACCOUNT = { id: 'acc-9', system: 'GOOGLE_WORKSPACE' };
const DANA = { id: 'p-3', displayName: 'Dana Reyes', customers: [{ name: 'Acme Corp' }] };

function answer(payload: { profile: typeof DANA | null; codes?: string[] }) {
  act(() =>
    commit.mock.calls[0]?.[0].onCompleted({
      markAccountAsPerson: {
        profile: payload.profile,
        leftOutAccountId: payload.profile ? 'left-out:acc-9' : null,
        userErrors: (payload.codes ?? []).map(code => ({ code, message: '', field: null })),
      },
    }),
  );
}

describe('useMarkAccountAsPerson', () => {
  beforeEach(() => {
    hook = null;
    commit.mockReset();
    toast.mockReset();
    markListChanged.mockReset();
    onAnswered.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<Harness />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("sends the row's directory account, and puts the person on the Users list under the profile's name", () => {
    act(() => hook?.markAsPerson(ACCOUNT));
    expect(commit).toHaveBeenCalledWith(
      expect.objectContaining({ variables: { input: { directoryAccountId: 'acc-9' } } }),
    );
    expect([...(hook?.markingIds ?? [])]).toEqual(['acc-9']);

    // The profile may be one that already existed (the account's verified address belongs to it).
    answer({ profile: DANA });

    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(toast).toHaveBeenCalledWith({
      title: 'Moved to Users',
      description: 'Dana Reyes is now a user at Acme Corp.',
      variant: 'success',
    });
    expect(hook?.markingIds.size).toBe(0);
    expect(onAnswered).toHaveBeenCalledTimes(1);
  });

  it('names no customer for a person who has none', () => {
    act(() => hook?.markAsPerson(ACCOUNT));
    answer({ profile: { ...DANA, customers: [] } });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Dana Reyes is now a user.' }));
  });

  it('reads an account someone else made a person as already decided, and reads the lists again', () => {
    act(() => hook?.markAsPerson(ACCOUNT));
    answer({ profile: null, codes: ['ACCOUNT_ALREADY_LINKED'] });

    expect(toast).toHaveBeenCalledWith({
      title: 'Already decided',
      description: 'This account already belongs to a person.',
      variant: 'info',
    });
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(onAnswered).toHaveBeenCalledTimes(1);
  });

  it('lets the next row go while one is on its way, and each answer settles its own row', () => {
    act(() => hook?.markAsPerson(ACCOUNT));
    act(() => hook?.markAsPerson({ ...ACCOUNT, id: 'acc-10' }));
    expect(commit).toHaveBeenCalledTimes(2);
    expect([...(hook?.markingIds ?? [])]).toEqual(['acc-9', 'acc-10']);

    answer({ profile: DANA });
    expect([...(hook?.markingIds ?? [])]).toEqual(['acc-10']);
  });

  it('sends a row once while its decision is on its way', () => {
    act(() => hook?.markAsPerson(ACCOUNT));
    act(() => hook?.markAsPerson(ACCOUNT));
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['ACCOUNT_DEPROVISIONED', 'GOOGLE_WORKSPACE', 'This account was deleted in Google Workspace.'],
    ['ACCOUNT_NOT_FOUND', 'MICROSOFT_365', 'This account no longer exists in Microsoft 365.'],
  ])("names the account's own directory in a refusal: %s in %s", (code, system, description) => {
    act(() => hook?.markAsPerson({ id: 'acc-9', system }));
    answer({ profile: null, codes: [code] });

    expect(toast).toHaveBeenCalledWith({
      title: 'Could not move this account to Users',
      description,
      variant: 'destructive',
    });
  });
});
