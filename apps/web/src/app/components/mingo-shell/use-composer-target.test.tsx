/**
 * The composer target rule (PLAN §3.7): home is a new chat, entered once per
 * visit and again once its sheet closes; every other page continues the selected chat; any send from a page that is
 * not the chat page goes to its chat — at once into the open one, as soon as the id
 * is known for a created one; sends on the chat page stay put.
 *
 * A panel send is the panel's (`EmbeddableChat` sends through the engine); the hook is told it went out
 * (`onMessageSent`), which `panelSend` below does the way the panel does: tell, then send.
 */

import type { UnifiedChatState } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { create } from 'zustand';
import { routes } from '@/lib/routes';
import type { ComposerRoute } from './mingo-dock-route';
import { followsToChatPage, useComposerTarget } from './use-composer-target';

/** The session's selection, settable from the test the way the store is from anywhere. */
const selection = create<{ active: string | null }>(() => ({ active: null }));
const select = (id: string | null) => selection.setState({ active: id });

const selectDialog = vi.fn(select);
const navigate = vi.fn();
const sendMessage = vi.fn<UnifiedChatState['sendMessage']>();
/** The engine's create in flight (`isDialogsLoading`), settable from the test. */
const creating = create<{ on: boolean }>(() => ({ on: false }));
const sendInNewDialog = vi.fn<(text: string) => Promise<string | null>>();
const createIntentDialog = vi.fn<(intent: string) => Promise<string | null>>(async () => null);
const openSheet = vi.fn();

const probe = { target: null as ReturnType<typeof useComposerTarget> | null };
const target = () => {
  if (!probe.target) throw new Error('the harness has not rendered');
  return probe.target;
};

function Harness({ route, sheetOpen, phone }: { route: ComposerRoute; sheetOpen: boolean; phone: boolean }) {
  const active = selection(s => s.active);
  const isDialogsLoading = creating(s => s.on);
  const state = { activeDialogId: active, selectDialog, isDialogsLoading } as unknown as UnifiedChatState;
  const result = useComposerTarget({
    route,
    state,
    sendInNewDialog,
    createIntentDialog,
    navigate,
    openSheet,
    sheetOpen,
    phone,
  });
  useEffect(() => {
    probe.target = result;
  });
  return null;
}

/**
 * A send whose create and whose own completion the test releases separately, like the real two round trips. The
 * engine's create shows as `isDialogsLoading` while it runs, and its id commits with its end.
 */
function deferredCreate(newId: string | null) {
  const created = Promise.withResolvers<void>();
  const finished = Promise.withResolvers<void>();
  const send = async () => {
    creating.setState({ on: true });
    await created.promise;
    if (newId) select(newId);
    creating.setState({ on: false });
    await finished.promise;
  };
  return { send, releaseCreate: () => created.resolve(), finish: () => finished.resolve() };
}

/** A send from the panel: it tells the host which chat the send goes into, then sends through the engine. */
function panelSend(text: string): Promise<void | boolean> {
  target().onMessageSent({ dialogId: selection.getState().active });
  return sendMessage(text);
}

let container: HTMLDivElement;
let root: Root;

function render(
  route: ComposerRoute,
  { sheetOpen = false, phone = false }: { sheetOpen?: boolean; phone?: boolean } = {},
) {
  act(() => {
    root.render(<Harness route={route} sheetOpen={sheetOpen} phone={phone} />);
  });
}

describe('useComposerTarget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    selection.setState({ active: null });
    creating.setState({ on: false });
    probe.target = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('deselects the open chat on entering home, once per visit', () => {
    select('a');
    render('page');
    expect(selectDialog).not.toHaveBeenCalled();

    render('home');
    expect(selectDialog).toHaveBeenCalledTimes(1);
    expect(selectDialog).toHaveBeenCalledWith(null);

    // A chat appearing on home afterwards (a send created it) is not deselected.
    act(() => select('b'));
    render('home');
    expect(selectDialog).toHaveBeenCalledTimes(1);

    // Leaving and coming back is a new visit.
    render('page');
    render('home');
    expect(selectDialog).toHaveBeenCalledTimes(2);
  });

  it('keeps a chat collapsed back over home while the sheet is up, then makes home a new chat', async () => {
    sendMessage.mockResolvedValue(undefined);
    select('a');
    render('chat');
    render('home', { sheetOpen: true });
    expect(selectDialog).not.toHaveBeenCalled();

    // Its sends continue it in the sheet: home does not leave for the chat page.
    await act(async () => {
      await panelSend('and the other one?');
    });
    expect(navigate).not.toHaveBeenCalled();

    render('home', { sheetOpen: false });
    expect(selectDialog).toHaveBeenCalledTimes(1);
    expect(selectDialog).toHaveBeenCalledWith(null);
  });

  it('does not deselect on any other page', () => {
    select('a');
    for (const route of ['page', 'chat', 'full-width'] as const) render(route);
    expect(selectDialog).not.toHaveBeenCalled();
    expect(selection.getState().active).toBe('a');
  });

  it('opens a chat created by a send from a page over that page, once its id is known', async () => {
    render('page');
    const { send, releaseCreate, finish } = deferredCreate('new-1');
    sendMessage.mockImplementation(send);

    let sending: Promise<unknown> = Promise.resolve();
    act(() => {
      sending = panelSend('Why is it offline?');
    });
    expect(openSheet).not.toHaveBeenCalled();

    await act(async () => releaseCreate());
    expect(openSheet).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();

    await act(async () => {
      finish();
      await sending;
    });
    expect(openSheet).toHaveBeenCalledTimes(1);
  });

  it('opens the chat a send creates on its page on a phone, from home or a page', async () => {
    for (const route of ['home', 'page'] as const) {
      navigate.mockClear();
      select(null);
      render(route, { phone: true });
      const { send, releaseCreate, finish } = deferredCreate(`new-${route}`);
      sendMessage.mockImplementation(send);

      let sending: Promise<unknown> = Promise.resolve();
      act(() => {
        sending = panelSend('Why is it offline?');
      });
      await act(async () => releaseCreate());
      expect(navigate).toHaveBeenCalledWith(routes.mingo.chat(`new-${route}`));
      expect(openSheet).not.toHaveBeenCalled();
      await act(async () => {
        finish();
        await sending;
      });
    }
  });

  it('opens the open chat on its page for a reply on a phone', async () => {
    sendMessage.mockResolvedValue(undefined);
    select('a');
    render('page', { phone: true });
    await act(async () => {
      await panelSend('and the other one?');
    });
    expect(navigate).toHaveBeenCalledWith(routes.mingo.chat('a'));
    expect(openSheet).not.toHaveBeenCalled();
  });

  it('opens the open chat over the page for a reply sent from any other page, and stays on it', async () => {
    sendMessage.mockResolvedValue(undefined);
    for (const route of ['page', 'full-width'] as const) {
      openSheet.mockClear();
      select('a');
      render(route);

      await act(async () => {
        await panelSend('and the other one?');
      });

      expect(openSheet).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();
    }
  });

  it('stays put for a send into the open chat on the chat page', async () => {
    select('a');
    render('chat');
    sendMessage.mockResolvedValue(undefined);

    await act(async () => {
      await panelSend('and the other one?');
    });

    expect(navigate).not.toHaveBeenCalled();
  });

  it('stays put when a send on the chat page creates a chat: the page follows it itself', async () => {
    render('chat');
    const { send, releaseCreate, finish } = deferredCreate('new-3');
    sendMessage.mockImplementation(send);

    let sending: Promise<unknown> = Promise.resolve();
    act(() => {
      sending = panelSend('a new one');
    });
    await act(async () => releaseCreate());
    await act(async () => {
      finish();
      await sending;
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('stays on the chat page when the page selects its chat', () => {
    render('chat');
    act(() => select('a'));
    act(() => select('b'));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('does not navigate when a page selection changes the chat without a send', () => {
    select('a');
    render('page');
    act(() => select('b'));
    expect(navigate).not.toHaveBeenCalled();
  });

  it("takes a chat that becomes active on home without a send to its page (the tour's)", () => {
    render('home');
    act(() => select('tour-1'));
    expect(navigate).toHaveBeenCalledWith(routes.mingo.chat('tour-1'));
    expect(openSheet).not.toHaveBeenCalled();
  });

  it('leaves a chat selected into the sheet over home there', () => {
    render('home', { sheetOpen: true });
    act(() => select('b'));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens a chat created by a send from home over home, and makes home new again once it closes', async () => {
    render('home');
    const { send, releaseCreate, finish } = deferredCreate('new-home');
    sendInNewDialog.mockImplementation(async () => {
      await send();
      return null;
    });

    let sending: Promise<string | null> = Promise.resolve(null);
    act(() => {
      sending = target().sendInNewDialog('List every online machine');
    });
    await act(async () => releaseCreate());
    expect(openSheet).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
    await act(async () => {
      finish();
      await sending;
    });

    render('home', { sheetOpen: true });
    expect(selectDialog).not.toHaveBeenCalled();
    render('home', { sheetOpen: false });
    expect(selectDialog).toHaveBeenCalledWith(null);
    expect(selection.getState().active).toBeNull();
  });

  it('opens an always-new send over the page, away from the chat open there', async () => {
    select('a');
    render('page');
    const { send, releaseCreate, finish } = deferredCreate('new-2');
    sendInNewDialog.mockImplementation(async () => {
      await send();
      return null;
    });

    let sending: Promise<string | null> = Promise.resolve(null);
    act(() => {
      sending = target().sendInNewDialog('Meet Mingo');
    });
    await act(async () => releaseCreate());
    expect(openSheet).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();

    await act(async () => {
      finish();
      await sending;
    });
  });

  // MISSING 1.9: the busy / send / create toasts are the session's (`useMingoDialogChat`);
  // the wrappers must neither swallow a failure nor change what the caller is told.
  it("hands the session's answer back to the caller: its result, and its failure", async () => {
    render('page');
    sendInNewDialog.mockResolvedValueOnce('new-4');
    await act(async () => {
      await expect(target().sendInNewDialog('a new one')).resolves.toBe('new-4');
    });

    const failure = new Error('Send Failed');
    sendInNewDialog.mockRejectedValueOnce(failure);
    await act(async () => {
      await expect(target().sendInNewDialog('a new one')).rejects.toBe(failure);
    });
    // The failed create disarmed the follow: a later pick from the sidebar opens nothing.
    navigate.mockClear();
    openSheet.mockClear();
    act(() => select('picked'));
    expect(navigate).not.toHaveBeenCalled();
    expect(openSheet).not.toHaveBeenCalled();
  });

  it('disarms when a panel send created nothing, once the engine is done creating', async () => {
    render('page');
    const { send, releaseCreate, finish } = deferredCreate(null);
    sendMessage.mockImplementation(send);

    await act(async () => {
      const sending = panelSend('hello');
      releaseCreate();
      finish();
      await sending;
    });
    act(() => select('picked-from-the-sidebar'));

    expect(navigate).not.toHaveBeenCalled();
    expect(openSheet).not.toHaveBeenCalled();
  });

  it.each([
    ['over the page on a desktop', { phone: false, navigations: [], sheets: 1 }],
    ['on its page on a phone', { phone: true, navigations: [[routes.mingo.chat('intent-1')]], sheets: 0 }],
  ])('opens an intent chat once, %s, when a panel send goes into it before it opened', async (_name, expected) => {
    render('page', { phone: expected.phone });
    const { send, releaseCreate, finish } = deferredCreate('intent-1');
    createIntentDialog.mockImplementationOnce(async () => {
      await send();
      return 'intent-1';
    });
    act(() => void target().createIntentDialog('CREATE_POLICY'));
    // The engine holds the send until that chat exists (CU-17tkuw69k15): no chat of its own.
    sendMessage.mockImplementationOnce(() => new Promise<boolean>(() => {}));
    act(() => void panelSend('disk below 10%'));
    await act(async () => releaseCreate());
    await act(async () => finish());
    expect(navigate.mock.calls).toEqual(expected.navigations);
    expect(openSheet).toHaveBeenCalledTimes(expected.sheets);

    // Followed: a chat picked later is not taken for it.
    act(() => select('another'));
    expect(navigate.mock.calls).toEqual(expected.navigations);
    expect(openSheet).toHaveBeenCalledTimes(expected.sheets);
  });

  it('does not show the open chat for a panel send that goes into the intent chat created from it', async () => {
    act(() => select('old'));
    render('page');
    const { send, releaseCreate, finish } = deferredCreate('intent-2');
    createIntentDialog.mockImplementationOnce(async () => {
      await send();
      return 'intent-2';
    });
    act(() => void target().createIntentDialog('CREATE_POLICY'));
    sendMessage.mockImplementationOnce(() => new Promise<boolean>(() => {}));
    act(() => void panelSend('disk below 10%'));
    expect(openSheet).not.toHaveBeenCalled();

    await act(async () => releaseCreate());
    await act(async () => finish());
    expect(openSheet).toHaveBeenCalledTimes(1);
  });

  it('shows the open chat for a reply again once the intent chat could not be created', async () => {
    act(() => select('old'));
    render('page');
    createIntentDialog.mockResolvedValueOnce(null);
    await act(async () => {
      await target().createIntentDialog('CREATE_POLICY');
    });
    act(() => void panelSend('a reply'));
    expect(openSheet).toHaveBeenCalledTimes(1);
  });

  it('keeps a panel send armed while the engine is still creating its chat', async () => {
    render('page');
    const { send, releaseCreate, finish } = deferredCreate('new-5');
    sendMessage.mockImplementation(send);

    let sending: Promise<unknown> = Promise.resolve();
    act(() => {
      sending = panelSend('hello');
    });
    expect(openSheet).not.toHaveBeenCalled();
    await act(async () => releaseCreate());
    expect(openSheet).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish();
      await sending;
    });
  });
});

describe('followsToChatPage', () => {
  it('is home with the sheet down only: the route that hands an active chat to its page', () => {
    expect(followsToChatPage('home', false)).toBe(true);
    expect(followsToChatPage('home', true)).toBe(false);
    expect(followsToChatPage('chat', false)).toBe(false);
    expect(followsToChatPage('page', false)).toBe(false);
  });
});

/**
 * The engine's selection as `useChatEngine` keeps it: React state (`internalDialogId`), set by
 * `openDialog` after the create's round trip, outside any event. An intent create
 * (`createAndOpenDialog`) returns its id right after that, with nothing sent, so the send has
 * returned before React renders the selection (CU-17tkuw6924d). A prompt's goes on to publish,
 * by which time the id has committed.
 */
const engine = { open: null as ((id: string) => void) | null };
async function engineIntentCreate(newId: string): Promise<string | null> {
  await Promise.resolve();
  engine.open?.(newId);
  return newId;
}

function EngineHarness({ route, sheetOpen, phone }: { route: ComposerRoute; sheetOpen: boolean; phone: boolean }) {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    engine.open = setActive;
  }, []);
  const state = { activeDialogId: active, selectDialog, isDialogsLoading: false } as unknown as UnifiedChatState;
  const result = useComposerTarget({
    route,
    state,
    sendInNewDialog,
    createIntentDialog,
    navigate,
    openSheet,
    sheetOpen,
    phone,
  });
  useEffect(() => {
    probe.target = result;
  });
  return null;
}

describe('useComposerTarget with an intent chat the engine opens after its create returns', () => {
  const renderEngine = (route: ComposerRoute, { phone = false }: { phone?: boolean } = {}) =>
    act(() => {
      root.render(<EngineHarness route={route} sheetOpen={false} phone={phone} />);
    });

  beforeEach(() => {
    vi.clearAllMocks();
    probe.target = null;
    engine.open = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('opens it on its page on a phone, and each click opens its own', async () => {
    renderEngine('page', { phone: true });
    for (const newId of ['intent-1', 'intent-2']) {
      createIntentDialog.mockImplementationOnce(() => engineIntentCreate(newId));
      await act(async () => {
        await expect(target().createIntentDialog('CREATE_POLICY')).resolves.toBe(newId);
      });
      expect(navigate).toHaveBeenLastCalledWith(routes.mingo.chat(newId));
    }
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(openSheet).not.toHaveBeenCalled();
  });

  it('opens it over the page on a desktop', async () => {
    renderEngine('page');
    createIntentDialog.mockImplementationOnce(() => engineIntentCreate('intent-3'));
    await act(async () => {
      await target().createIntentDialog('CREATE_POLICY');
    });
    expect(openSheet).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('follows only the chat the create returned: another chat committed first is not taken for it', async () => {
    renderEngine('page', { phone: true });
    createIntentDialog.mockImplementationOnce(async () => 'intent-4');
    await act(async () => {
      await target().createIntentDialog('CREATE_POLICY');
    });
    act(() => engine.open?.('picked-from-the-list'));
    act(() => engine.open?.('intent-4'));
    expect(navigate).not.toHaveBeenCalled();
    expect(openSheet).not.toHaveBeenCalled();
  });
});
