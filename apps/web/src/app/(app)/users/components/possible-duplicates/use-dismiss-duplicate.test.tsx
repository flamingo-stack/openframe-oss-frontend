/**
 * Not the Same Person (CONTRACT.md 0.12 §1, `dismissPossibleDuplicate`): when the pair leaves the list, and what the
 * technician is told, also when another one decided it first.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { commit, toast, markListChanged } = vi.hoisted(() => ({
  commit: vi.fn(),
  toast: vi.fn(),
  markListChanged: vi.fn(),
}));
vi.mock('react-relay', () => ({ graphql: () => ({}), useMutation: () => [commit, false] }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/list-refresh', () => ({ markListChanged }));

import { pairLeavesList, useDismissDuplicate } from './use-dismiss-duplicate';

const DISMISSED = { dismissedId: 'dup-1', userErrors: [] };
const refused = (code: string, message = '') => ({ dismissedId: null, userErrors: [{ code, message, field: null }] });

describe('pairLeavesList', () => {
  it('lets the pair go when it was dismissed now, or decided by someone else', () => {
    expect(pairLeavesList(DISMISSED)).toBe(true);
    expect(pairLeavesList(refused('DUPLICATE_NOT_FOUND'))).toBe(true);
  });

  it('keeps the pair after any other refusal, or no answer', () => {
    expect(pairLeavesList(refused('FORBIDDEN', 'No'))).toBe(false);
    expect(pairLeavesList(null)).toBe(false);
  });
});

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
  function answer(payload: unknown) {
    act(() => hook?.dismiss('dup-1'));
    act(() => commit.mock.calls[0]?.[0].onCompleted({ dismissPossibleDuplicate: payload }));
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

  it('sends the pair, reads the lists again and says the two stay two', () => {
    answer(DISMISSED);

    expect(commit).toHaveBeenCalledWith(expect.objectContaining({ variables: { input: { id: 'dup-1' } } }));
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(toast).toHaveBeenCalledWith({
      title: 'Kept as two profiles',
      description: "They won't be suggested as a pair again.",
      variant: 'success',
    });
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('reads a pair someone else decided as already decided, and takes it off too', () => {
    answer(refused('DUPLICATE_NOT_FOUND'));

    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(toast).toHaveBeenCalledWith({
      title: 'Already decided',
      description: 'Someone already decided this.',
      variant: 'info',
    });
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('leaves the pair where it is when the decision failed', () => {
    act(() => hook?.dismiss('dup-1'));
    act(() => commit.mock.calls[0]?.[0].onError(new Error('Network down')));

    expect(markListChanged).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Could not keep the pair apart', variant: 'destructive' }),
    );
    expect(onSettled).toHaveBeenCalledTimes(1);
  });
});
