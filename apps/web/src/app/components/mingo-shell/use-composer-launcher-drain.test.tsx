/**
 * What goes home from the launcher: from a page it is a new chat about that page, what
 * the home's chip and the first message then read. From the chat page, about no page.
 * Beside a page in the two-column v2 shell, a new chat stays there (CU-17tkuw6dvzc).
 */

import type { EmbeddableChatHandle } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { routes } from '@/lib/routes';
import type { ComposerRoute } from './mingo-dock-route';
import { useMingoSheetStore } from './mingo-sheet-store';
import { useComposerLauncherDrain } from './use-composer-launcher-drain';

const navigate = vi.fn<(href: string) => void>();

const showColumnForNewChat = vi.fn<() => void>();

function fakeHandle(): EmbeddableChatHandle {
  return {
    startNewChat: vi.fn(),
    prefillDraft: vi.fn(),
    showWhatToAsk: vi.fn(),
    openContextPicker: vi.fn(),
    focusComposer: vi.fn(),
  };
}

function Harness({
  route,
  handle = null,
  phone = true,
  besidePage = false,
}: {
  route: ComposerRoute;
  handle?: EmbeddableChatHandle | null;
  phone?: boolean;
  /** The dock offers the chat column for a new chat (Manhattan v2, two columns). */
  besidePage?: boolean;
}) {
  useComposerLauncherDrain({
    handle,
    route,
    sendInNewDialog: async () => null,
    createIntentDialog: async () => null,
    selectDialog: () => {},
    openSheet: () => {},
    whatToAskPage: false,
    phone,
    navigate,
    showColumnForNewChat: besidePage ? showColumnForNewChat : undefined,
  });
  return null;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  navigate.mockReset();
  showColumnForNewChat.mockReset();
  useMingoSheetStore.setState({ outsidePage: '/incidents/', newChatPage: null });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useMingoLauncherStore.setState({ dockRequest: null });
  useMingoSheetStore.setState({ outsidePage: null, newChatPage: null });
  window.sessionStorage.clear();
});

describe('useComposerLauncherDrain on a phone', () => {
  it('sends a draft raised on a page home, as a new chat about that page', () => {
    act(() => {
      useMingoLauncherStore.getState().draftToMingo({ text: 'Fix this' });
      root.render(<Harness route="page" />);
    });

    expect(navigate).toHaveBeenCalledWith(routes.mingo.home);
    expect(useMingoSheetStore.getState().newChatPage).toBe('/incidents/');
  });

  it('starts a chat sent home from the chat page about no page', () => {
    act(() => {
      useMingoLauncherStore.getState().startNewChat();
      root.render(<Harness route="chat" />);
    });

    expect(navigate).toHaveBeenCalledWith(routes.mingo.home);
    expect(useMingoSheetStore.getState().newChatPage).toBeNull();
  });
});

describe('useComposerLauncherDrain: a new chat beside a page (Manhattan v2, two columns, CU-17tkuw6dvzc)', () => {
  it('starts it in the chat column: no way home, the page kept, the composer focused', () => {
    const handle = fakeHandle();
    act(() => {
      useMingoLauncherStore.getState().startNewChat();
      root.render(<Harness route="page" handle={handle} phone={false} besidePage />);
    });

    expect(navigate).not.toHaveBeenCalled();
    expect(handle.startNewChat).toHaveBeenCalledOnce();
    expect(showColumnForNewChat).toHaveBeenCalledOnce();
    expect(handle.focusComposer).toHaveBeenCalledOnce();
    expect(useMingoLauncherStore.getState().dockRequest).toBeNull();
    expect(useMingoSheetStore.getState().newChatPage).toBeNull();
  });

  it('beside a full-height page too', () => {
    const handle = fakeHandle();
    act(() => {
      useMingoLauncherStore.getState().startNewChat();
      root.render(<Harness route="full-width" handle={handle} phone={false} besidePage />);
    });

    expect(navigate).not.toHaveBeenCalled();
    expect(handle.startNewChat).toHaveBeenCalledOnce();
  });

  it('waits for the chat module, keeping the request, then serves it there', () => {
    act(() => {
      useMingoLauncherStore.getState().startNewChat();
      root.render(<Harness route="page" handle={null} phone={false} besidePage />);
    });

    expect(navigate).not.toHaveBeenCalled();
    expect(showColumnForNewChat).not.toHaveBeenCalled();
    expect(useMingoLauncherStore.getState().dockRequest).toEqual({ kind: 'newChat' });

    const handle = fakeHandle();
    act(() => root.render(<Harness route="page" handle={handle} phone={false} besidePage />));

    expect(navigate).not.toHaveBeenCalled();
    expect(handle.startNewChat).toHaveBeenCalledOnce();
    expect(showColumnForNewChat).toHaveBeenCalledOnce();
    expect(useMingoLauncherStore.getState().dockRequest).toBeNull();
  });

  it('still goes home from a page with no chat column to offer (one column, the Mingo-first shell)', () => {
    const handle = fakeHandle();
    act(() => {
      useMingoLauncherStore.getState().startNewChat();
      root.render(<Harness route="page" handle={handle} phone={false} />);
    });

    expect(navigate).toHaveBeenCalledWith(routes.mingo.home);
    expect(handle.startNewChat).not.toHaveBeenCalled();
  });

  it('resets on Mingo home as before, with no column to show', () => {
    const handle = fakeHandle();
    act(() => {
      useMingoLauncherStore.getState().startNewChat();
      root.render(<Harness route="home" handle={handle} phone={false} besidePage />);
    });

    expect(navigate).not.toHaveBeenCalled();
    expect(handle.startNewChat).toHaveBeenCalledOnce();
    expect(showColumnForNewChat).not.toHaveBeenCalled();
    expect(handle.focusComposer).not.toHaveBeenCalled();
  });

  it('goes home from the chat page as before', () => {
    const handle = fakeHandle();
    act(() => {
      useMingoLauncherStore.getState().startNewChat();
      root.render(<Harness route="chat" handle={handle} phone={false} besidePage />);
    });

    expect(navigate).toHaveBeenCalledWith(routes.mingo.home);
    expect(handle.startNewChat).not.toHaveBeenCalled();
    expect(showColumnForNewChat).not.toHaveBeenCalled();
  });

  it('keeps a draft raised on a page in the composer under it, not in the column', () => {
    const handle = fakeHandle();
    act(() => {
      useMingoLauncherStore.getState().draftToMingo({ text: 'Fix this' });
      root.render(<Harness route="page" handle={handle} phone={false} besidePage />);
    });

    expect(handle.prefillDraft).toHaveBeenCalledWith({ text: 'Fix this' });
    expect(showColumnForNewChat).not.toHaveBeenCalled();
  });
});
