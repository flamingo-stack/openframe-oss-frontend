/**
 * "Fix with Mingo" with a chat open (CU-17tkuw6ebka), on the real lib panel: the draft must land in the new
 * chat's composer. The session's chat state runs beside the dock (`MingoChatRunner`) and reaches it through a
 * store published from a layout effect, so the dock sees a dialog switch one render after the state changed.
 * `prefillDraft` written into the open chat's composer was then dropped by the composer reset that switch
 * brings; the drain now starts the new chat first and writes the draft once the dock shows no chat.
 *
 * Runs outside `act()` on purpose: `act` flushes effects in an order the browser does not, and hid the bug.
 */

import {
  ChatEngineProvider,
  type ChatContextPickerConfig,
  EmbeddableChat,
  type EmbeddableChatHandle,
  type UnifiedChatState,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { type ChatRuntime, ChatRuntimeContext } from '@flamingo-stack/openframe-frontend-core/contexts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { useComposerLauncherDrain } from './use-composer-launcher-drain';

const runtime = {
  endpoints: {
    chatStreamUrl: '/test/chat',
    commandsUrl: '',
    buildListUrl: () => null,
    attachmentUploadUrl: '/test/upload',
    attachmentViewUrlPrefix: '/test/view/',
    identityUrl: '',
  },
  navigation: { mode: 'host' },
} as unknown as ChatRuntime;

const PICKER: ChatContextPickerConfig = {
  entityTypes: [{ type: 'INSIGHT', label: 'Incident', marker: 'insight' }],
  renderItems: () => null,
};

const OPEN_CHAT = { id: 'd-1', title: 'Open chat', timestamp: new Date('2026-12-01T00:00:00Z') };
const THREAD = [
  { id: 'm-1', role: 'user', metadata: { createdAt: '2026-12-01T00:00:00Z' }, parts: [{ type: 'text', text: 'hi' }] },
] as unknown as UnifiedChatState['messages'];

const DRAFT = {
  text: 'Investigate this incident',
  mentions: [{ type: 'INSIGHT', id: 'incident-7', label: 'Disk is almost full' }],
};

/** The session's chat state: a stand-in engine whose `selectDialog` really moves the selection. */
function useEngine(initialDialogId: string | null): UnifiedChatState {
  const [activeDialogId, setActiveDialogId] = useState(initialDialogId);
  const noop = () => {};
  const asyncNoop = async () => {};
  return {
    messages: activeDialogId ? THREAD : ([] as unknown as UnifiedChatState['messages']),
    isLoading: false,
    streamingPhase: 'idle',
    sendMessage: asyncNoop,
    stopMessage: noop,
    clearMessages: noop,
    discussRef: noop,
    dialogs: [OPEN_CHAT],
    activeDialogId,
    activeDialog: activeDialogId ? OPEN_CHAT : null,
    selectDialog: setActiveDialogId,
    startNewDialog: () => Promise.resolve(null),
    deleteDialog: asyncNoop,
    renameDialog: asyncNoop,
    archiveDialog: asyncNoop,
    isDialogsLoading: false,
    dialogsError: false,
    reloadDialogs: noop,
    isMessagesLoading: false,
    hasMoreDialogs: false,
    loadMoreDialogs: asyncNoop,
    hasMoreMessages: false,
    loadMoreMessages: asyncNoop,
    actions: {},
    dialogTokenUsage: null,
    connectionState: 'connected',
  } as unknown as UnifiedChatState;
}

/** `MingoChatStore` in miniature: published by the runner, read with `useSyncExternalStore`. */
function createStore() {
  let state: UnifiedChatState | null = null;
  const listeners = new Set<() => void>();
  return {
    publish(next: UnifiedChatState) {
      state = next;
      for (const listener of listeners) listener();
    },
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
type Store = ReturnType<typeof createStore>;

/** `MingoChatRunner`: the state runs beside the dock and is published from a layout effect. */
function Runner({ store, initialDialogId }: { store: Store; initialDialogId: string | null }) {
  const state = useEngine(initialDialogId);
  useLayoutEffect(() => store.publish(state), [store, state]);
  return null;
}

/** `DockChat` in miniature: the panel, its handle, and the launcher drain on a page beside the chat. */
function Dock({ store }: { store: Store }) {
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [handle, setHandle] = useState<EmbeddableChatHandle | null>(null);
  useComposerLauncherDrain({
    handle,
    activeDialogId: state?.activeDialogId ?? null,
    route: 'page',
    sendInNewDialog: async () => null,
    createIntentDialog: async () => null,
    selectDialog: () => {},
    openSheet: () => {},
    whatToAskPage: false,
    phone: false,
    navigate: () => {},
  });
  if (!state) return null;
  return (
    <ChatEngineProvider engine={state}>
      {/* `modes={{}}`: Mingo-only, the host's engine, as `useOpenframeChatProps` passes it. */}
      <EmbeddableChat
        ref={setHandle}
        modes={{}}
        shell="inline"
        appearance="v2"
        open
        closable={false}
        rail="none"
        threadContainer={null}
        contextPicker={PICKER}
      />
    </ChatEngineProvider>
  );
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  useMingoLauncherStore.setState({ dockRequest: null });
});

const tick = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const editor = () => document.body.querySelector<HTMLElement>('[contenteditable="true"]');

/** Mounts the dock, then raises the draft the way "Fix with Mingo" does: after an await, outside any event. */
async function fixWithMingo(initialDialogId: string | null) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const store = createStore();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root?.render(
      <QueryClientProvider client={client}>
        <ChatRuntimeContext.Provider value={runtime}>
          <Runner store={store} initialDialogId={initialDialogId} />
          <Dock store={store} />
        </ChatRuntimeContext.Provider>
      </QueryClientProvider>,
    );
  });
  // The chat module loads lazily: wait for the composer.
  for (let i = 0; i < 30 && !editor(); i++) await act(async () => tick(50));

  const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  env.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    useMingoLauncherStore.getState().draftToMingo(DRAFT);
    await tick(300);
  } finally {
    env.IS_REACT_ACT_ENVIRONMENT = true;
  }
}

describe('Fix with Mingo on the real panel, the chat state published beside the dock (CU-17tkuw6ebka)', () => {
  it('with a chat open, the draft lands in the new chat: its text and its incident chip', async () => {
    await fixWithMingo(OPEN_CHAT.id);

    expect(editor()?.textContent).toContain(DRAFT.text);
    expect(document.body.querySelector('[role="group"][aria-label="Context Disk is almost full"]')).not.toBeNull();
    expect(useMingoLauncherStore.getState().dockRequest).toBeNull();
  });

  it('with no chat open, the draft lands as before', async () => {
    await fixWithMingo(null);

    expect(editor()?.textContent).toContain(DRAFT.text);
    expect(document.body.querySelector('[role="group"][aria-label="Context Disk is almost full"]')).not.toBeNull();
  });
});
