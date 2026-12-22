'use client';

import {
  type PlaybookRequest,
  playbookStartedByChip,
  WHAT_CAN_YOU_DO_MESSAGE,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { EmbeddableChatHandle } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { type MingoDockRequest, useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import type { DialogIntent } from '@/app/(app)/tickets/constants';
import { routes } from '@/lib/routes';
import { type ComposerRoute, isSheetRoute } from './mingo-dock-route';
import { useMingoSheetStore } from './mingo-sheet-store';

/**
 * Publishes the dock to the launcher store while it is mounted: the launchers (Fix
 * with Mingo, Help Center "Ask Mingo") offer themselves only while it is.
 */
export function usePublishComposerDock(): void {
  const setDockMounted = useMingoLauncherStore(s => s.setDockMounted);
  useLayoutEffect(() => {
    setDockMounted(true);
    return () => setDockMounted(false);
  }, [setDockMounted]);
}

interface ComposerLauncherDrainOptions {
  /** The dock chat's handle; null until its lazily loaded module has mounted. Requests wait for it. */
  handle: EmbeddableChatHandle | null;
  /**
   * The chat open in the dock, as the panel draws it (`UnifiedChatState.activeDialogId`): a draft
   * waits until it is none (CU-17tkuw6ebka).
   */
  activeDialogId: string | null;
  route: ComposerRoute;
  /** The follow-wrapped always-new send (`useComposerTarget`). */
  sendInNewDialog: (text: string, sent?: { playbook?: PlaybookRequest }) => Promise<string | null>;
  /** The follow-wrapped intent chat (`useComposerTarget`). */
  createIntentDialog: (intent: DialogIntent) => Promise<string | null>;
  /** Selects a chat for the session (`UnifiedChatState.selectDialog`). */
  selectDialog: (dialogId: string) => void;
  /** Raise the chat over the page (`useMingoSheetStore.show`). */
  openSheet: () => void;
  /** The chat page is "What to ask Mingo?" (`routes.mingo.whatToAsk`). */
  whatToAskPage: boolean;
  /** A phone: no composer under its pages, and a chat takes the screen there (its page). */
  phone: boolean;
  navigate: (href: string) => void;
  /**
   * The Manhattan v2 centre with two columns: puts the chat column on screen beside the page
   * for a new chat (`ManhattanChatView` `split`). Given, a new chat asked for on a page starts
   * there instead of on Mingo's home (CU-17tkuw6dvzc). Undefined where there is no column to
   * show it in (one column, a phone, the Mingo-first shell): the new chat goes home.
   */
  showColumnForNewChat?: () => void;
}

/**
 * Drains the launcher's dock request:
 *  - a draft (Fix with Mingo: the incident's prompt + its `@insight` chip) lands in
 *    the composer under the page it was raised on, as a new chat, and the user's send
 *    opens that chat over the page — as the classic drawer took it beside the page.
 *    From home and the chat page it goes home, as "start a new chat" always does:
 *    home is a new chat, and the chat page re-selects its `?id=` (it would take the new
 *    chat back before it is left, and draw the empty new chat on its way out). The
 *    request waits until the dock is there; the way home does not wait for the chat
 *    module to load. A phone has no composer under its pages: there a draft goes home,
 *    a new chat that takes the screen, about the page it was raised on (`newChatPage`).
 *    Wherever it lands, with a chat open the new chat starts first and the draft is written
 *    once the dock shows none: the chat state runs in `MingoChatRunner` and reaches the dock
 *    a render after it changes, so a draft written while the old chat is still drawn is
 *    dropped by the composer reset the switch to the new chat brings (CU-17tkuw6ebka);
 *  - a new chat (New Chat in the sidebar, an ask surface with no question) goes home,
 *    a new chat with no page; in the Manhattan v2 centre with two columns, asked for on a
 *    page it starts in the chat column beside that page instead (`showColumnForNewChat`),
 *    the page kept and the chat about it: its chip in the composer, sent with every message
 *    (CU-17tkuw6dvzc). The chat is reset in place, so that one waits for the chat module;
 *  - a prompt (Meet Mingo, Help Center "Ask Mingo") is sent at once in a new chat,
 *    which then opens over the page, home included (`useComposerTarget`);
 *  - an intent ("Generate with AI" on a create button) creates its chat at once —
 *    Mingo greets in it, nothing is sent — and opens it as a prompt does;
 *  - an existing chat (a notification, "Open Mingo Session", the sidebar's history) opens
 *    over the page, home included; from the chat page, and on a phone, on its own page;
 *  - "What to ask Mingo?" sends its own words, with the hub's `/what-can-you-do` command beside
 *    them, at once in a new chat, as a prompt is: the page it was asked on stays until that chat exists, then the chat
 *    opens with the command in it, never an empty chat first. Its own page
 *    (`routes.mingo.whatToAsk`) is only where a link or a reload lands: it sends the command
 *    in a new chat each time it is arrived at, and asked for there it asks again. The server
 *    answers it as a turn, so the chat it creates is an ordinary one.
 */
export function useComposerLauncherDrain({
  handle,
  activeDialogId,
  route,
  sendInNewDialog,
  createIntentDialog,
  selectDialog,
  openSheet,
  whatToAskPage,
  phone,
  navigate,
  showColumnForNewChat,
}: ComposerLauncherDrainOptions): void {
  const dockRequest = useMingoLauncherStore(s => s.dockRequest);
  const consumeDockRequest = useMingoLauncherStore(s => s.consumeDockRequest);
  // The request already sent home, so re-renders while that navigation is pending do not push again.
  const sentHomeRef = useRef<MingoDockRequest | null>(null);
  // The draft a new chat was started for, so re-renders while that chat is on its way do not start it again.
  const newChatForDraftRef = useRef<MingoDockRequest | null>(null);

  useEffect(() => {
    if (!dockRequest) return;
    if (dockRequest.kind === 'whatToAsk' && !whatToAskPage) {
      consumeDockRequest();
      void sendInNewDialog(dockRequest.label, {
        playbook: playbookStartedByChip({ playbook: WHAT_CAN_YOU_DO_MESSAGE }),
      });
      return;
    }
    if (dockRequest.kind === 'open') {
      consumeDockRequest();
      if (route !== 'chat' && !phone) {
        selectDialog(dockRequest.dialogId);
        openSheet();
      } else {
        navigate(routes.mingo.chat(dockRequest.dialogId));
      }
      return;
    }
    // A prompt and an intent create their chat at once, from wherever they were raised;
    // a draft fills the composer of the page it was raised on; the suggestions show on
    // their page, which this is by now; a new chat beside a page starts in the chat column.
    const besidePage = dockRequest.kind === 'newChat' && isSheetRoute(route) && showColumnForNewChat !== undefined;
    const inPlace =
      dockRequest.kind === 'prompt' ||
      dockRequest.kind === 'intent' ||
      dockRequest.kind === 'whatToAsk' ||
      (dockRequest.kind === 'draft' && isSheetRoute(route) && !phone) ||
      besidePage;
    if (!inPlace && route !== 'home') {
      if (sentHomeRef.current !== dockRequest) {
        sentHomeRef.current = dockRequest;
        if (isSheetRoute(route)) useMingoSheetStore.getState().rememberNewChatPage();
        navigate(routes.mingo.home);
      }
      return;
    }
    if (!handle) return;
    // A draft fills a new chat's composer. With a chat still open here, `prefillDraft` would write it into the
    // open chat's composer, which the new chat then replaces (CU-17tkuw6ebka): the new chat starts first, and
    // the draft waits, kept, for the render that shows no chat.
    if (dockRequest.kind === 'draft' && activeDialogId !== null) {
      if (newChatForDraftRef.current !== dockRequest) {
        newChatForDraftRef.current = dockRequest;
        handle.startNewChat();
      }
      return;
    }
    const request = consumeDockRequest();
    if (!request) return;
    if (request.kind === 'prompt') void sendInNewDialog(request.prompt, { playbook: request.playbook });
    else if (request.kind === 'intent') void createIntentDialog(request.intent);
    else if (request.kind === 'draft') handle.prefillDraft(request.draft);
    else if (request.kind === 'newChat') {
      handle.startNewChat();
      if (besidePage) {
        showColumnForNewChat();
        // Asked from the sidebar: the keyboard goes to the composer, where the new chat is typed.
        handle.focusComposer();
      }
    } else if (request.kind === 'whatToAsk') handle.showWhatToAsk();
  }, [
    dockRequest,
    handle,
    activeDialogId,
    consumeDockRequest,
    sendInNewDialog,
    createIntentDialog,
    selectDialog,
    openSheet,
    whatToAskPage,
    phone,
    route,
    navigate,
    showColumnForNewChat,
  ]);

  // Arriving at "What to ask Mingo?" shows its suggestions, once per visit: the way there
  // from a launcher, a reload, a link. Its own requests there are served above.
  const whatToAskShownRef = useRef(false);
  useEffect(() => {
    if (!whatToAskPage) {
      whatToAskShownRef.current = false;
      return;
    }
    if (!handle || whatToAskShownRef.current) return;
    whatToAskShownRef.current = true;
    handle.showWhatToAsk();
  }, [whatToAskPage, handle]);
}
