/**
 * Not the Same Person (CONTRACT.md 0.12 §1, `dismissPossibleDuplicate`): when the pair leaves the list, and what the
 * technician is told, also when another one decided it first.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { commit, toast, markListChanged, readDuplicateDecision } = vi.hoisted(() => ({
  commit: vi.fn(),
  toast: vi.fn(),
  markListChanged: vi.fn(),
  readDuplicateDecision: vi.fn(),
}));
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useMutation: () => [commit, false],
  useRelayEnvironment: () => 'environment',
}));
vi.mock('./read-duplicate-decision', () => ({ readDuplicateDecision }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/list-refresh', () => ({ markListChanged }));

import { asInstant } from '@/lib/graphql-scalars';
import type { DuplicatePair } from './possible-duplicate-pair';
import { useDismissDuplicate } from './use-dismiss-duplicate';

const DISMISSED = { dismissedId: 'dup-1', userErrors: [] };
const refused = (code: string, message = '') => ({ dismissedId: null, userErrors: [{ code, message, field: null }] });

const PAIR: DuplicatePair = {
  id: 'dup-1',
  synced: { id: 'p-1', name: 'Dana Reyes', email: 'dana@northwind.test' },
  directory: 'Microsoft 365',
  handMade: { id: 'p-2', name: 'D. Reyes', email: null },
  matches: 'Address',
  foundAt: asInstant('2026-12-20T10:00:00Z'),
};

describe('useDismissDuplicate', () => {
  let container: HTMLDivElement;
  let root: Root;
  let hook: ReturnType<typeof useDismissDuplicate> | null;
  const onSettled = vi.fn();

  function Harness() {
    const dismiss = useDismissDuplicate(onSettled);
    useEffect(() => {
      hook = dismiss;
    });
    return null;
  }

  /** Sends the pair, and gives its answer. */
  async function answer(payload: unknown) {
    act(() => hook?.dismiss(PAIR));
    await act(async () => commit.mock.calls[0]?.[0].onCompleted({ dismissPossibleDuplicate: payload }));
  }

  beforeEach(() => {
    hook = null;
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<Harness />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('sends the pair, reads the lists again and says the two stay two', async () => {
    await answer(DISMISSED);

    expect(commit).toHaveBeenCalledWith(expect.objectContaining({ variables: { input: { id: 'dup-1' } } }));
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(toast).toHaveBeenCalledWith({
      title: 'Kept as two profiles',
      description: "They won't be suggested as a pair again.",
      variant: 'success',
    });
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['who that was', 'Kai Novak decided 1m ago that these are two different people.'],
    ['only that, when it is not known who', null],
  ])('takes off a pair someone else decided first, and says %s', async (_, decision) => {
    readDuplicateDecision.mockResolvedValue(decision);
    await answer(refused('DUPLICATE_NOT_FOUND'));

    expect(readDuplicateDecision).toHaveBeenCalledWith('environment', PAIR);
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(toast).toHaveBeenCalledWith({
      title: 'Already decided',
      description: decision ?? 'Someone already decided this.',
      variant: 'info',
    });
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('keeps the pair after any other refusal, and looks for no decision', async () => {
    await answer(refused('FORBIDDEN', 'You may not.'));

    expect(markListChanged).not.toHaveBeenCalled();
    expect(readDuplicateDecision).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({
      title: 'Could not keep the pair apart',
      description: 'You may not.',
      variant: 'destructive',
    });
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('leaves the pair where it is when the decision failed', () => {
    act(() => hook?.dismiss(PAIR));
    act(() => commit.mock.calls[0]?.[0].onError(new Error('Network down')));

    expect(markListChanged).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Could not keep the pair apart', variant: 'destructive' }),
    );
    expect(onSettled).toHaveBeenCalledTimes(1);
  });
});
