import type { UnifiedChatState } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { create } from 'zustand';
import { noteMingoDialogMissing, useMingoDialogRowsStore } from '@/app/(app)/mingo/stores/mingo-dialog-rows-store';
import { useManhattanCentreStore } from '@/app/components/manhattan-shell/manhattan-centre-store';
import type { ComposerRoute } from './mingo-dock-route';
import { RESTORE_LOCK_MAX_MS, useChatBehindPage } from './use-chat-behind-page';

const KEY = 'of.mingo-chat-behind-page';

interface Session {
  active: string | null;
  loading: boolean;
  messagesLoading: boolean;
  ids: string[];
  /** The open chat's own record, as the host resolves it. */
  record: { id: string; archived?: boolean } | null;
  notFound: boolean;
  dialogError: string | null;
}

const INITIAL: Session = {
  active: null,
  loading: true,
  messagesLoading: false,
  ids: [],
  record: null,
  notFound: false,
  dialogError: null,
};

/** The session's chat state as far as the hook reads it, settable from the test. */
const session = create<Session>(() => INITIAL);
const selectDialog = vi.fn((id: string | null) => session.setState({ active: id }));

function Harness({ route }: { route: ComposerRoute }) {
  const { active, loading, messagesLoading, ids, record, notFound, dialogError } = session();
  const state = {
    activeDialogId: active,
    activeDialog: record,
    isDialogsLoading: loading,
    isMessagesLoading: messagesLoading,
    dialogsError: false,
    dialogError,
    dialogs: ids.map(id => ({ id, title: id })),
    selectDialog,
  } as unknown as UnifiedChatState;
  useChatBehindPage({ route, state, dialogNotFound: notFound });
  return null;
}

let container: HTMLDivElement;
let root: Root;

function render(route: ComposerRoute) {
  act(() => root.render(<Harness route={route} />));
}

const centre = () => useManhattanCentreStore.getState();

describe('useChatBehindPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    session.setState(INITIAL);
    useManhattanCentreStore.setState({
      restoredDialogId: null,
      restoringDialogId: null,
      restorePendingId: null,
      quietNotFoundId: null,
    });
    useMingoDialogRowsStore.setState({ missing: new Set() });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('brings the chat back on a page at once, before the list has loaded (CU-17tkuw6dfxm)', () => {
    window.sessionStorage.setItem(KEY, 'a');
    useManhattanCentreStore.setState({ restoringDialogId: 'a' });
    render('page');

    expect(selectDialog).toHaveBeenCalledWith('a');
    expect(window.sessionStorage.getItem(KEY)).toBe('a');
    // Brought back, not opened: the v2 centre keeps a closed chat column closed (CU-17tkuw66xzn).
    expect(centre().restoredDialogId).toBe('a');
    // Still on its way until its own answer: the column and the dock draw it, not Start Work.
    expect(centre().restoringDialogId).toBe('a');
    expect(centre().quietNotFoundId).toBe('a');
    // Not known to exist yet: the composer takes no message (CU-17tkuw6ft7b).
    expect(centre().restorePendingId).toBe('a');
  });

  it('holds the composer in one column too, where the column draws nothing on its way (CU-17tkuw6ft7b)', () => {
    window.sessionStorage.setItem(KEY, 'a');
    render('page');

    expect(selectDialog).toHaveBeenCalledWith('a');
    expect(centre().restoringDialogId).toBeNull();
    expect(centre().restorePendingId).toBe('a');
    act(() => session.setState({ record: { id: 'a' } }));
    expect(centre().restorePendingId).toBeNull();
    expect(session.getState().active).toBe('a');
  });

  it('ends the restore once the chat record answers that it is there', () => {
    window.sessionStorage.setItem(KEY, 'a');
    useManhattanCentreStore.setState({ restoringDialogId: 'a' });
    render('page');
    act(() => session.setState({ record: { id: 'a' } }));

    expect(centre().restoringDialogId).toBeNull();
    expect(centre().restorePendingId).toBeNull();
    expect(centre().quietNotFoundId).toBeNull();
    expect(session.getState().active).toBe('a');
    expect(window.sessionStorage.getItem(KEY)).toBe('a');
  });

  it('keeps a chat past the first page of the list: it is loaded, not missing', () => {
    window.sessionStorage.setItem(KEY, 'old');
    useManhattanCentreStore.setState({ restoringDialogId: 'old' });
    render('page');
    act(() => session.setState({ loading: false, ids: ['a', 'b'] }));
    // The list does not settle it: only the chat's own record says whether it is archived.
    expect(centre().restoringDialogId).toBe('old');
    act(() => session.setState({ record: { id: 'old' } }));

    expect(centre().restoringDialogId).toBeNull();
    expect(session.getState().active).toBe('old');
    expect(window.sessionStorage.getItem(KEY)).toBe('old');
  });

  it('lets an archived chat go when its record answers after the list and its messages (CU-17tkuw6ft74)', () => {
    window.sessionStorage.setItem(KEY, 'a');
    useManhattanCentreStore.setState({ restoringDialogId: 'a' });
    render('page');
    act(() => session.setState({ loading: false, ids: ['b'], messagesLoading: false }));
    expect(centre().restoringDialogId).toBe('a');
    act(() => session.setState({ record: { id: 'a', archived: true } }));

    expect(session.getState().active).toBeNull();
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
    expect(centre().restoringDialogId).toBeNull();
    expect(centre().quietNotFoundId).toBeNull();
  });

  it('waits for the record past the list and its messages, and keeps the chat when it never answers', () => {
    vi.useFakeTimers();
    try {
      window.sessionStorage.setItem(KEY, 'a');
      useManhattanCentreStore.setState({ restoringDialogId: 'a' });
      render('page');
      act(() => vi.advanceTimersByTime(1000));
      act(() => session.setState({ loading: false, ids: ['b'] }));
      // Counted from the selection, not from the list's answer.
      act(() => vi.advanceTimersByTime(RESTORE_LOCK_MAX_MS - 1001));
      expect(centre().restoringDialogId).toBe('a');
      expect(centre().restorePendingId).toBe('a');
      act(() => vi.advanceTimersByTime(1));

      expect(centre().restoringDialogId).toBeNull();
      expect(centre().restorePendingId).toBeNull();
      expect(centre().quietNotFoundId).toBeNull();
      expect(session.getState().active).toBe('a');
      expect(window.sessionStorage.getItem(KEY)).toBe('a');
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets a deleted chat go and forgets it, leaving the quiet mark to the runner', () => {
    window.sessionStorage.setItem(KEY, 'gone');
    useManhattanCentreStore.setState({ restoringDialogId: 'gone' });
    render('full-width');
    act(() => session.setState({ notFound: true, dialogError: 'not found' }));

    expect(selectDialog).toHaveBeenLastCalledWith(null);
    expect(session.getState().active).toBeNull();
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
    expect(centre().restoringDialogId).toBeNull();
    expect(centre().restorePendingId).toBeNull();
    // The runner passes over the toast for it and clears the mark (`mingo-chat-runner`).
    expect(centre().quietNotFoundId).toBe('gone');
  });

  it("lets a deleted chat go on its record alone, before its messages' read gives up (CU-17tkuw6ft7b)", () => {
    window.sessionStorage.setItem(KEY, 'gone');
    useManhattanCentreStore.setState({ restoringDialogId: 'gone' });
    render('page');
    act(() => noteMingoDialogMissing('gone'));

    expect(selectDialog).toHaveBeenLastCalledWith(null);
    expect(session.getState().active).toBeNull();
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
    expect(centre().restoringDialogId).toBeNull();
    expect(centre().restorePendingId).toBeNull();
    // No error came for it, and none will for a chat no longer open: the quiet mark goes with the restore.
    expect(centre().quietNotFoundId).toBeNull();
  });

  it('lets an archived chat go and forgets it', () => {
    window.sessionStorage.setItem(KEY, 'a');
    useManhattanCentreStore.setState({ restoringDialogId: 'a' });
    render('page');
    act(() => session.setState({ record: { id: 'a', archived: true } }));

    expect(session.getState().active).toBeNull();
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
    expect(centre().restoringDialogId).toBeNull();
    expect(centre().quietNotFoundId).toBeNull();
  });

  it('keeps the chat when it failed to load but its record says it is there: the runner toasts that one', () => {
    window.sessionStorage.setItem(KEY, 'a');
    useManhattanCentreStore.setState({ restoringDialogId: 'a' });
    render('page');
    act(() => session.setState({ dialogError: 'network' }));
    // Its record has not answered yet: nothing is settled, the quiet mark holds the toast back.
    expect(centre().restoringDialogId).toBe('a');
    expect(centre().quietNotFoundId).toBe('a');

    act(() => session.setState({ record: { id: 'a' } }));
    expect(session.getState().active).toBe('a');
    expect(window.sessionStorage.getItem(KEY)).toBe('a');
    expect(centre().restoringDialogId).toBeNull();
    expect(centre().quietNotFoundId).toBeNull();
  });

  it('lets a deleted chat go silently when its error comes a render before its "not found"', () => {
    window.sessionStorage.setItem(KEY, 'gone');
    useManhattanCentreStore.setState({ restoringDialogId: 'gone' });
    render('page');
    act(() => session.setState({ dialogError: 'not found', loading: false }));
    expect(centre().restoringDialogId).toBe('gone');
    act(() => session.setState({ notFound: true }));

    expect(session.getState().active).toBeNull();
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
    expect(centre().restoringDialogId).toBeNull();
    expect(centre().quietNotFoundId).toBe('gone');
  });

  it('ends the restore at its limit after a failure whose record never answers', () => {
    vi.useFakeTimers();
    try {
      window.sessionStorage.setItem(KEY, 'a');
      useManhattanCentreStore.setState({ restoringDialogId: 'a' });
      render('page');
      act(() => session.setState({ dialogError: 'network', loading: false }));
      act(() => vi.advanceTimersByTime(RESTORE_LOCK_MAX_MS - 1));
      expect(centre().restorePendingId).toBe('a');
      act(() => vi.advanceTimersByTime(1));
      expect(centre().restoringDialogId).toBeNull();
      expect(centre().restorePendingId).toBeNull();
      expect(centre().quietNotFoundId).toBeNull();
      expect(session.getState().active).toBe('a');
    } finally {
      vi.useRealTimers();
    }
  });

  it('never drops the chat the user picked while the restored one was loading', () => {
    window.sessionStorage.setItem(KEY, 'a');
    useManhattanCentreStore.setState({ restoringDialogId: 'a' });
    render('page');
    act(() => session.setState({ active: 'b' }));
    act(() => session.setState({ record: { id: 'b', archived: true }, notFound: false }));

    expect(session.getState().active).toBe('b');
    expect(window.sessionStorage.getItem(KEY)).toBe('b');
    expect(centre().restoringDialogId).toBeNull();
    expect(centre().restorePendingId).toBeNull();
  });

  it('ends the restore when the user starts a new chat first', () => {
    window.sessionStorage.setItem(KEY, 'a');
    useManhattanCentreStore.setState({ restoringDialogId: 'a' });
    render('page');
    act(() => session.setState({ active: null }));

    expect(centre().restoringDialogId).toBeNull();
    expect(centre().restorePendingId).toBeNull();
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
  });

  it('brings nothing back on home or on the chat page, and ends any restore', () => {
    for (const route of ['home', 'chat'] as const) {
      act(() => root.unmount());
      root = createRoot(container);
      window.sessionStorage.setItem(KEY, 'a');
      useManhattanCentreStore.setState({ restoringDialogId: 'a' });
      session.setState({ ...INITIAL, loading: false, ids: ['a'] });
      render(route);
      expect(selectDialog).not.toHaveBeenCalled();
      expect(centre().restoringDialogId).toBeNull();
      expect(centre().restorePendingId).toBeNull();
    }
  });

  it('remembers the chat a chat page selects', () => {
    render('chat');
    act(() => session.setState({ active: 'a' }));
    expect(window.sessionStorage.getItem(KEY)).toBe('a');
  });

  it('remembers every change of the open chat after the restore', () => {
    session.setState({ loading: false, ids: ['a', 'b'] });
    render('page');
    act(() => session.setState({ active: 'b' }));
    expect(window.sessionStorage.getItem(KEY)).toBe('b');
    act(() => session.setState({ active: null }));
    expect(window.sessionStorage.getItem(KEY)).toBeNull();
  });

  it('restores once per mount, not on every later deselect', () => {
    window.sessionStorage.setItem(KEY, 'a');
    render('page');
    act(() => session.setState({ record: { id: 'a' } }));
    expect(selectDialog).toHaveBeenCalledTimes(1);
    act(() => session.setState({ active: null }));
    render('page');
    expect(selectDialog).toHaveBeenCalledTimes(1);
  });
});
