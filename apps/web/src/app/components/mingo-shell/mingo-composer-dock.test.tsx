/**
 * The Mingo-first composer dock: the session's one `EmbeddableChat`, drawing the session's
 * one engine (`ChatEngineProvider`), laid out per route: the thread portalled into the
 * chat page's node (an element there, `null` everywhere else, never `undefined`), no
 * memory strip on full-width pages; plus the launcher drain, the locked composer that
 * holds its place while the chat loads, and its own crash fallback.
 */

import { WHAT_CAN_YOU_DO_MESSAGE } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { ModelMenu } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act, forwardRef, type ReactNode, useEffect, useImperativeHandle } from 'react';
import { createPortal } from 'react-dom';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContextRefWithLabel } from '@/app/(app)/mingo/context/context-types';
import { MINGO_MODEL_FLAG } from '@/app/(app)/mingo/models/mingo-model-flag';
import { useMingoContextStore } from '@/app/(app)/mingo/stores/mingo-context-store';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { registerProfileFileReader } from '@/app/(app)/monitoring/profiles/profile-file-check';
import {
  CHECK_PROFILE_FILE,
  CHECK_PROFILE_FILE_REQUEST,
  OPEN_PROFILE_COMPOSER,
} from '@/app/(app)/monitoring/profiles/profile-quick-actions';
import { routes } from '@/lib/routes';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { useManhattanCentreStore } from '../manhattan-shell/manhattan-centre-store';
import { ManhattanDockContext } from '../manhattan-shell/manhattan-dock-context';
import { useChatPageNodeStore } from './chat-page-node-store';
import { useDockFileDropStore } from './dock-file-drop';
import { MingoComposerDock } from './mingo-composer-dock';
import { composerRouteOf, dockViewOf } from './mingo-dock-route';
import { useMingoSheetStore } from './mingo-sheet-store';

const appMode = vi.hoisted(() => ({ saas: true }));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => appMode.saas,
}));

const {
  panel,
  nav,
  surface,
  builder,
  shell,
  identity,
  viewport,
  composer,
  tour,
  fileCheck,
  CONTEXT_MEMORY,
  RENDER_MENTION,
  RENDER_CONTEXT_ITEM,
} = vi.hoisted(() => ({
  panel: {
    props: null as Record<string, unknown> | null,
    /** The engine the dock provided around the chat (`ChatEngineProvider`). */
    engine: null as unknown,
    mounts: 0,
    /** The thread portalled into `threadContainer` mounted: once per container it lands in. */
    threadMounts: 0,
    /** The chat module has loaded: the handle exists. */
    loaded: true,
    /** The locked composer's props, while it draws. */
    loading: null as Record<string, unknown> | null,
    startNewChat: vi.fn(),
    showWhatToAsk: vi.fn(),
    prefillDraft: vi.fn(),
    focusComposer: vi.fn(),
  },
  nav: { pathname: '/devices/', search: '', push: vi.fn() },
  surface: { value: null as unknown },
  builder: { lastOptions: null as Record<string, unknown> | null },
  shell: { mobile: false },
  identity: { enabled: null as boolean | null },
  /** `useMdUp()`: false on a phone. */
  viewport: { mdUp: true as boolean | undefined },
  /** The slot the v2 composer hangs in (`useManhattanComposerPlace`). */
  composer: { place: null as 'page' | 'column' | null },
  /** What the dock handed the tour: where its conversation is on screen, and the block's ×. */
  tour: {
    input: null as { onScreen?: boolean; onClose?: () => void; held?: boolean } | null,
    /** What the tour returns as its block (`aboveComposer`): null unless a test sets it. */
    block: null as ReactNode,
  },
  fileCheck: { publish: vi.fn(), toast: vi.fn() },
  CONTEXT_MEMORY: { items: [{ type: 'DEVICE', id: 'm-1', label: 'web-01' }], onRemove: () => {} },
  RENDER_MENTION: () => null,
  RENDER_CONTEXT_ITEM: () => null,
}));

/** The host extensions the dock provided around the chat. */
const hostExtensions = vi.hoisted(() => ({ value: null as unknown }));

vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', () => {
  function FakeThread() {
    useEffect(() => {
      panel.threadMounts += 1;
    }, []);
    return null;
  }
  return {
    MingoQuickActionWall: () => <div>quick actions loading</div>,
    EmbeddableChat: forwardRef<unknown, Record<string, unknown>>(function FakeEmbeddableChat(props, ref) {
      const { loaded } = panel;
      useImperativeHandle(
        ref,
        () =>
          loaded
            ? {
                startNewChat: panel.startNewChat,
                prefillDraft: panel.prefillDraft,
                showWhatToAsk: panel.showWhatToAsk,
                focusComposer: panel.focusComposer,
              }
            : null,
        [loaded],
      );
      useEffect(() => {
        panel.mounts += 1;
      }, []);
      panel.props = props;
      // As the real chat does: the thread portals into its container, so a new container is a
      // new thread (React remounts a portal whose container changes).
      const container = props.threadContainer;
      return container instanceof HTMLElement ? createPortal(<FakeThread />, container) : null;
    }),
    ChatEngineProvider: ({ children, engine }: { children: ReactNode; engine: unknown }) => {
      panel.engine = engine;
      return children;
    },
    ChatHostExtensionsProvider: ({ children, value }: { children: ReactNode; value: unknown }) => {
      hostExtensions.value = value;
      return children;
    },
    ChatIdentityProvider: ({ children, enabled }: { children: ReactNode; enabled: boolean }) => {
      identity.enabled = enabled;
      return children;
    },
    // Draws what its props say about the context strip, so a server render and a hydration that
    // were handed different strips differ in their markup, as the real composer's do.
    ChatComposer: (props: Record<string, unknown>) => {
      panel.loading = props;
      const memory = (props.contextMemoryItems as unknown[] | undefined) ?? [];
      return (
        <>
          <p>locked composer</p>
          {memory.length > 0 && <i>{memory.length} in context</i>}
          {props.contextLeading ? <b>{props.contextLeading as ReactNode}</b> : null}
        </>
      );
    },
    ModelDisplay: () => null,
  };
});
vi.mock('@flamingo-stack/openframe-frontend-core/components', () => ({
  LoadingRegion: ({ children }: { children: ReactNode }) => <div aria-busy="true">{children}</div>,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/icons-v2', () => ({
  Chevron02UpIcon: () => null,
  MessageTextIcon: () => null,
  PackageCheckIcon: () => null,
  Refresh01RightIcon: () => null,
  Collapse02Icon: () => null,
  Expand01Icon: () => null,
  Expand02Icon: () => null,
  XmarkIcon: () => null,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', () => ({
  Button: ({ children, onClick, ...rest }: { children: ReactNode; onClick?: () => void; 'aria-label'?: string }) => (
    <button type="button" onClick={onClick} aria-label={rest['aria-label']}>
      {children}
    </button>
  ),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useMdUp: () => viewport.mdUp,
  useToast: () => ({ toast: fileCheck.toast }),
}));
vi.mock('../manhattan-shell/manhattan-composer-host', () => ({ useManhattanComposerPlace: () => composer.place }));
vi.mock('@flamingo-stack/openframe-frontend-core/utils', () => ({
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(' '),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ push: nav.push }),
}));
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/lib/platform', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isMobileShell: () => shell.mobile,
}));
vi.mock('@/app/(app)/mingo/providers/mingo-chat-provider', () => ({
  useMingoChatSurface: () => surface.value,
}));
vi.mock('@/app/(app)/mingo/hooks/use-mingo-unified-chat-state', () => ({
  publishMingoMessage: fileCheck.publish,
  snapshotSendContext: () => ({ currentPage: { kind: 'OTHER', title: 'New Configuration Profile' } }),
}));
vi.mock('@/app/(app)/tickets/constants', () => ({ DIALOG_INTENT: { CREATE_PROFILE: 'CREATE_PROFILE' } }));
// The tour has tests of its own (and its Relay reads need the compiler): no tour here,
// the state passes through.
vi.mock('@/app/(app)/mingo/tour/use-mingo-tour', () => ({
  useMingoTour: (input: { state: unknown; onScreen?: boolean; onClose?: () => void }) => {
    tour.input = input;
    return { state: input.state, aboveComposer: tour.block };
  },
}));
vi.mock('../reset-onboarding-dialog', () => ({
  ResetOnboardingDialog: () => null,
  useCanResetOnboarding: () => false,
}));
vi.mock('../dev-onboarding-shortcuts', () => ({
  ResetInitialSetupDialog: () => null,
  useDevOnboardingMenuItems: () => [],
}));
// The chip has tests of its own (its sources import Relay queries); none here.
const pageChip = vi.hoisted(() => ({ node: null as ReactNode }));
vi.mock('./use-page-chip', () => ({ usePageChip: () => pageChip.node }));
// The audit event card has tests of its own (it reads its event through Relay); here: that the dock hands it to the chat.
const AUDIT_CARD = vi.hoisted(() => ({ handles: (type: string) => type === 'auditEvent', render: () => null }));
vi.mock('@/app/(app)/logs-page/audit/components/audit-event-record-card', () => ({
  AUDIT_EVENT_RECORD_CARD: AUDIT_CARD,
}));
// Mingo Memory's chat seams have their own tests; the dock only hands them to the chat.
vi.mock('@/app/(app)/mingo/memory/chat/use-memory-chat-extensions', () => ({ useMemoryChatExtensions: () => ({}) }));
vi.mock('@/app/(app)/mingo/memory/chat/chat-memory-strip', () => ({ ChatMemoryStrip: () => null }));
// The files have tests of their own (`use-mingo-attachments.test.tsx`); here: what the dock hands the chat.
const mingoFiles = vi.hoisted((): { value: unknown; state: unknown } => ({ value: undefined, state: null }));
vi.mock('./use-mingo-attachments', () => ({
  useMingoAttachments: (state: unknown) => {
    mingoFiles.state = state;
    return mingoFiles.value;
  },
}));
// The props builder has tests of its own; here: what the dock asks of it.
vi.mock('./use-openframe-chat-props', () => ({
  OPENFRAME_QUICK_ACTION_ACCENT: 'grey',
  useOpenframeChatProps: (options: Record<string, unknown>) => {
    builder.lastOptions = options;
    return {
      contextMemory: CONTEXT_MEMORY,
      contextPicker: { fromBuilder: true },
      renderRecordChip: RENDER_MENTION,
      renderContextItem: RENDER_CONTEXT_ITEM,
    };
  },
}));

/** The engine's one way to start a chat: a prompt sent at once, or an intent. */
const startNewDialog = vi.fn(
  async (_options?: { prompt?: string; intent?: string; title?: string }): Promise<string | null> => null,
);
const selectDialog = vi.fn();
/** The session's thread handlers: the dock must hand them to the chat untouched. */
const loadMoreMessages = vi.fn();
const actions = {
  approve: vi.fn(),
  reject: vi.fn(),
  approveEscalation: vi.fn(),
  rejectEscalation: vi.fn(),
  pickSuggestion: vi.fn(),
  selectAsk: vi.fn(),
};
const displayApprovalTypes = ['CLIENT'];
const stopMessage = vi.fn();

function setSurface({
  activeDialogId = null as string | null,
  enabled = true,
  error = null as Error | null,
  identityEnabled = true,
  modelMenu = null as ModelMenu | null,
  modelSelection = null as Record<string, unknown> | null,
} = {}) {
  surface.value = {
    chat: error
      ? null
      : {
          ...(modelMenu ? { modelSelection: { gate: 'on', current: null, contextSize: null, menu: modelMenu } } : {}),
          ...(modelSelection ? { modelSelection } : {}),
          state: {
            activeDialogId,
            dialogs: [],
            messages: [],
            selectDialog,
            sendMessage: vi.fn(),
            hasMoreMessages: true,
            loadMoreMessages,
            actions,
            displayApprovalTypes,
            stopMessage,
            startNewDialog,
          },
        },
    error,
    enabled,
    identityEnabled,
  };
}

let container: HTMLDivElement;
let root: Root;

function render(href: string) {
  const [pathname, search = ''] = href.split('?');
  nav.pathname = pathname;
  nav.search = search;
  act(() => {
    root.render(<MingoComposerDock />);
  });
}

const props = () => {
  if (!panel.props) throw new Error('the dock rendered no chat');
  return panel.props;
};

/** The chat draws the leading context node; here it lands in a node of its own. */
const leadingRoots: Root[] = [];
function renderLeading(): HTMLElement {
  const node = document.createElement('div');
  container.appendChild(node);
  const leadingRoot = createRoot(node);
  leadingRoots.push(leadingRoot);
  act(() => leadingRoot.render(props().composerContextLeading as ReactNode));
  return node;
}

interface HeaderAction {
  label: string;
  onClick: () => void;
}
/** The sheet's header actions the dock handed the chat. */
const headerActions = () => (props().threadHeaderActions as HeaderAction[] | undefined) ?? [];

describe('MingoComposerDock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    panel.props = null;
    panel.engine = null;
    panel.mounts = 0;
    panel.threadMounts = 0;
    panel.loaded = true;
    panel.loading = null;
    pageChip.node = null;
    builder.lastOptions = null;
    mingoFiles.value = undefined;
    mingoFiles.state = null;
    shell.mobile = false;
    identity.enabled = null;
    setSurface();
    // A published node is a page that has let the thread in, unless a test says otherwise.
    useChatPageNodeStore.setState({ node: null, chatMounted: false, threadReady: true });
    useFeatureFlagsStore.getState().reset();
    useMingoLauncherStore.setState({ dockMounted: false, dockRequest: null });
    useMingoSheetStore.setState({
      open: false,
      openAfterNavigation: false,
      node: null,
      lastPage: null,
      outsidePage: null,
    });
    viewport.mdUp = true;
    composer.place = null;
    tour.input = null;
    tour.block = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      for (const leadingRoot of leadingRoots.splice(0)) leadingRoot.unmount();
    });
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  describe('thread container', () => {
    it("is the chat page's node on the chat page", () => {
      const node = document.createElement('div');
      useChatPageNodeStore.setState({ node });
      render('/mingo/chat/');
      expect(props().threadContainer).toBe(node);
    });

    it('is null on the chat page before it has published its node', () => {
      render('/mingo/chat/');
      expect('threadContainer' in props()).toBe(true);
      expect(props().threadContainer).toBeNull();
    });

    it('is null on the chat page until the page lets the thread in, then its node', () => {
      const node = document.createElement('div');
      useChatPageNodeStore.setState({ node, threadReady: false });
      render('/mingo/chat/');
      expect('threadContainer' in props()).toBe(true);
      expect(props().threadContainer).toBeNull();
      act(() => useChatPageNodeStore.setState({ threadReady: true }));
      expect(props().threadContainer).toBe(node);
      expect(panel.mounts).toBe(1);
    });

    it('is null everywhere else, even while a chat page node is still published', () => {
      useChatPageNodeStore.setState({ node: document.createElement('div') });
      for (const pathname of ['/mingo/', '/devices/', '/devices/details/remote-shell/', '/settings/ai-settings/']) {
        render(pathname);
        expect('threadContainer' in props()).toBe(true);
        expect(props().threadContainer).toBeNull();
      }
    });

    it('keeps one chat mounted across routes and container changes', () => {
      const node = document.createElement('div');
      useChatPageNodeStore.setState({ node });
      for (const pathname of ['/mingo/', '/mingo/chat/', '/devices/details/remote-shell/', '/devices/', '/mingo/']) {
        render(pathname);
      }
      act(() => useChatPageNodeStore.setState({ node: null }));
      render('/mingo/chat/');
      act(() => useChatPageNodeStore.setState({ node }));
      expect(props().threadContainer).toBe(node);
      expect(panel.mounts).toBe(1);
    });

    it("is the sheet's node over a page while the sheet is up, with its two header actions", () => {
      setSurface({ activeDialogId: 'a' });
      const node = document.createElement('div');
      useMingoSheetStore.setState({ open: true, node });
      for (const pathname of ['/devices/', '/devices/details/remote-shell/']) {
        render(pathname);
        expect(props().threadContainer).toBe(node);
        expect(headerActions().map(action => action.label)).toEqual(['Open as full chat', 'Back to page']);
        expect(props().composerPlaceholder).toBe('Reply to Mingo…');
      }
    });

    it("centres the thread at the composer's width on the chat page only", () => {
      setSurface({ activeDialogId: 'a' });
      render('/mingo/chat/');
      expect(props().threadContentClassName).toBe('mx-auto w-full max-w-[760px]');
      useMingoSheetStore.setState({ open: true, node: document.createElement('div') });
      render('/devices/');
      expect(props().threadContentClassName).toBeUndefined();
    });

    it('ignores an open sheet on the chat page', () => {
      setSurface({ activeDialogId: 'a' });
      useMingoSheetStore.setState({ open: true, node: document.createElement('div') });
      const pageNode = document.createElement('div');
      useChatPageNodeStore.setState({ node: pageNode });
      render('/mingo/chat/');
      expect(props().threadContainer).toBe(pageNode);
    });

    it('raises a chat not created yet over home (collapsed from "What to ask Mingo?"), with only a way back', () => {
      const sheetNode = document.createElement('div');
      useMingoSheetStore.setState({ open: true, node: sheetNode });
      render('/mingo/');
      expect(props().threadContainer).toBe(sheetNode);
      expect(headerActions().map(action => action.label)).toEqual(['Back to page']);
      act(() => headerActions()[0].onClick());
      expect(useMingoSheetStore.getState().open).toBe(false);
    });

    it('sends "What to ask Mingo?" at once in a new chat, as a prompt, never by way of an empty chat', () => {
      render('/devices/');
      startNewDialog.mockClear();
      act(() => useMingoLauncherStore.getState().showWhatToAsk());
      expect(startNewDialog).toHaveBeenCalledExactlyOnceWith({ prompt: WHAT_CAN_YOU_DO_MESSAGE });
      expect(nav.push).not.toHaveBeenCalledWith(routes.mingo.whatToAsk);
      expect(useMingoLauncherStore.getState().dockRequest).toBeNull();
      expect(panel.showWhatToAsk).not.toHaveBeenCalled();
    });

    it('shows "What to ask Mingo?" on arrival at its own page, where a link or a reload lands', () => {
      render(routes.mingo.whatToAsk);
      expect(panel.showWhatToAsk).toHaveBeenCalledTimes(1);
      // Once per visit, not once per render.
      render(routes.mingo.whatToAsk);
      expect(panel.showWhatToAsk).toHaveBeenCalledTimes(1);
    });

    it('shows a fresh set when asked again on its page, and again on every visit', () => {
      render(routes.mingo.whatToAsk);
      act(() => useMingoLauncherStore.getState().showWhatToAsk());
      expect(panel.showWhatToAsk).toHaveBeenCalledTimes(2);
      expect(nav.push).not.toHaveBeenCalled();

      // A pick creates the chat and the page becomes its page; a later visit asks anew.
      render(`${routes.mingo.chat('a')}`);
      render(routes.mingo.whatToAsk);
      expect(panel.showWhatToAsk).toHaveBeenCalledTimes(3);
    });

    it('sends "What to ask Mingo?" from a chat page in a new chat too', () => {
      setSurface({ activeDialogId: 'a' });
      render(routes.mingo.chat('a'));
      startNewDialog.mockClear();
      act(() => useMingoLauncherStore.getState().showWhatToAsk());
      expect(startNewDialog).toHaveBeenCalledExactlyOnceWith({ prompt: WHAT_CAN_YOU_DO_MESSAGE });
      expect(nav.push).not.toHaveBeenCalledWith(routes.mingo.whatToAsk);
      expect(panel.showWhatToAsk).not.toHaveBeenCalled();
    });

    it('leads "What to ask Mingo?" back to the last page before its chat exists', () => {
      useMingoSheetStore.setState({ lastPage: '/devices/' });
      render(routes.mingo.whatToAsk);
      expect(headerActions().map(action => action.label)).toEqual(['Back to page', 'Close chat']);
      act(() => headerActions()[1].onClick());
      expect(nav.push).toHaveBeenCalledWith('/devices/');
    });

    it("leads to the chat's page from the sheet, or back to the page", () => {
      setSurface({ activeDialogId: 'a' });
      useMingoSheetStore.setState({ open: true, node: document.createElement('div') });
      render('/devices/');
      const [full, back] = headerActions();
      act(() => back.onClick());
      expect(useMingoSheetStore.getState().open).toBe(false);
      expect(nav.push).not.toHaveBeenCalled();

      act(() => useMingoSheetStore.setState({ open: true }));
      act(() => full.onClick());
      // Up over the page until the chat page comes: the page never shows undimmed meanwhile.
      expect(useMingoSheetStore.getState().open).toBe(true);
      expect(nav.push).toHaveBeenCalledWith(routes.mingo.chat('a'));
      render('/mingo/chat/');
      expect(props().threadContainer).not.toBe(useMingoSheetStore.getState().node);
    });

    it('is up from the first frame of the page it was asked to open on', () => {
      setSurface({ activeDialogId: 'a' });
      const sheetNode = document.createElement('div');
      useMingoSheetStore.setState({
        open: false,
        openAfterNavigation: true,
        askedFrom: '/mingo/chat',
        node: sheetNode,
      });
      render('/devices/');
      expect(props().threadContainer).toBe(sheetNode);
    });

    it('leads every chat page back to the last page, raised over it again', () => {
      setSurface({ activeDialogId: 'a' });
      useMingoSheetStore.setState({ lastPage: '/devices/?statuses=ONLINE' });
      render('/mingo/chat/');
      const [back] = headerActions();
      expect(back.label).toBe('Back to page');
      act(() => back.onClick());
      expect(nav.push).toHaveBeenCalledWith('/devices/?statuses=ONLINE');
      expect(useMingoSheetStore.getState()).toMatchObject({ openAfterNavigation: true });
      // The buttons stay until the page is reached.
      expect(headerActions().map(action => action.label)).toEqual(['Back to page', 'Close chat']);
    });

    it('closes every chat page to the last page, leaving the chat behind it', () => {
      setSurface({ activeDialogId: 'a' });
      useMingoSheetStore.setState({ lastPage: '/devices/?statuses=ONLINE' });
      render('/mingo/chat/');
      const close = headerActions()[1];
      expect(close.label).toBe('Close chat');
      act(() => close.onClick());
      expect(nav.push).toHaveBeenCalledWith('/devices/?statuses=ONLINE');
      expect(useMingoSheetStore.getState()).toMatchObject({ open: false, openAfterNavigation: false });
    });

    it("leads a chat page with no page before it back to Mingo's home", () => {
      setSurface({ activeDialogId: 'a' });
      render('/mingo/chat/');
      act(() => headerActions()[0].onClick());
      expect(nav.push).toHaveBeenCalledWith(routes.mingo.home);
    });

    it('offers no way back on the chat page before its chat is open', () => {
      useMingoSheetStore.setState({ lastPage: '/devices/' });
      render('/mingo/chat/');
      expect(headerActions()).toEqual([]);
    });

    it('raises a chat collapsed back to home over it, with both header actions', () => {
      setSurface({ activeDialogId: 'a' });
      const sheetNode = document.createElement('div');
      useMingoSheetStore.setState({ open: true, node: sheetNode });
      render('/mingo/');
      expect(props().threadContainer).toBe(sheetNode);
      expect(headerActions().map(action => action.label)).toEqual(['Open as full chat', 'Back to page']);
      // The composer replies to the chat in the sheet: no quick actions for a new one.
      expect(props().composerQuickActions).toBe(false);
      expect(selectDialog).not.toHaveBeenCalledWith(null);
    });
  });

  describe("the Getting Started block's ×", () => {
    const closeBlock = () => act(() => tour.input?.onClose?.());

    it('closes the sheet over a page, where the tour chat is on screen', () => {
      setSurface({ activeDialogId: 'a' });
      useMingoSheetStore.setState({ open: true, node: document.createElement('div') });
      render('/devices/');
      expect(tour.input?.onScreen).toBe(true);

      closeBlock();
      expect(useMingoSheetStore.getState().open).toBe(false);
      expect(nav.push).not.toHaveBeenCalled();
    });

    it('leaves a page as it is behind the chat: only the block goes', () => {
      setSurface({ activeDialogId: 'a' });
      render('/devices/');
      expect(tour.input?.onScreen).toBe(false);

      closeBlock();
      expect(useMingoSheetStore.getState().open).toBe(false);
      expect(nav.push).not.toHaveBeenCalled();
    });

    it('closes the chat page to the last page, as "Close chat" does', () => {
      setSurface({ activeDialogId: 'a' });
      useMingoSheetStore.setState({ lastPage: '/devices/?statuses=ONLINE' });
      render('/mingo/chat/');
      expect(tour.input?.onScreen).toBe(true);

      closeBlock();
      expect(nav.push).toHaveBeenCalledWith('/devices/?statuses=ONLINE');
      expect(useMingoSheetStore.getState()).toMatchObject({ open: false, openAfterNavigation: false });
    });

    it("closes a phone's chat page to the last page outside Mingo, as the top bar's × does", () => {
      viewport.mdUp = false;
      setSurface({ activeDialogId: 'a' });
      useMingoSheetStore.setState({ lastPage: '/devices/', outsidePage: '/tickets/' });
      render('/mingo/chat/');

      closeBlock();
      expect(nav.push).toHaveBeenCalledWith('/tickets/');
    });
  });

  // CU-17tkuw66yf1: "Start with Mingo" lands on home, where the dock creates the tour's chat and
  // home then leaves for its page; the tall block must not cover home for that moment.
  describe('the Getting Started block on Mingo home', () => {
    const BLOCK = 'getting-started-block';
    beforeEach(() => {
      tour.block = BLOCK;
    });

    it('is not drawn on home with the sheet down, where the chat leaves for its page', () => {
      setSurface({ activeDialogId: 'tour' });
      render(routes.mingo.home);
      expect(props().aboveComposer).toBeNull();
    });

    it('is drawn on the chat page the chat lands on', () => {
      setSurface({ activeDialogId: 'tour' });
      render('/mingo/chat/');
      expect(props().aboveComposer).toBe(BLOCK);
    });

    it('is drawn behind a page and over it in the sheet', () => {
      setSurface({ activeDialogId: 'tour' });
      render('/devices/');
      expect(props().aboveComposer).toBe(BLOCK);

      act(() => useMingoSheetStore.setState({ open: true, node: document.createElement('div') }));
      expect(props().aboveComposer).toBe(BLOCK);
    });

    it('is drawn over home in the sheet, where the chat stays', () => {
      setSurface({ activeDialogId: 'tour' });
      useMingoSheetStore.setState({ open: true, node: document.createElement('div') });
      render(routes.mingo.home);
      expect(props().aboveComposer).toBe(BLOCK);
    });
  });

  describe('a chat behind the page', () => {
    it('offers "Continue" at the start of the context strip, and says the reply continues it', () => {
      setSurface({ activeDialogId: 'a' });
      render('/devices/');
      expect(props().composerPlaceholder).toBe('Reply, or ask something else about this page…');
      const chip = renderLeading();
      expect(chip.textContent).toContain('Continue “chat”');

      act(() => chip.querySelector<HTMLButtonElement>('button:not([aria-label])')?.click());
      expect(useMingoSheetStore.getState().open).toBe(true);
      expect(props().composerContextLeading).toBeUndefined();
    });

    it('lets the chat go from its ×, so the next send from the page starts a new one', () => {
      setSurface({ activeDialogId: 'a' });
      render('/devices/');
      const chip = renderLeading();

      act(() => chip.querySelector<HTMLButtonElement>('[aria-label="Start a new chat instead"]')?.click());
      expect(panel.startNewChat).toHaveBeenCalledTimes(1);
      expect(useMingoSheetStore.getState().open).toBe(false);
    });

    it('offers nothing with no chat open, on home or on the chat page', () => {
      render('/devices/');
      expect(props().composerContextLeading).toBeUndefined();
      setSurface({ activeDialogId: 'a' });
      for (const pathname of ['/mingo/', '/mingo/chat/']) {
        render(pathname);
        expect(props().composerContextLeading).toBeUndefined();
      }
    });
  });

  it('is a docked chat that cannot close, without a rail, renaming inline', () => {
    render('/devices/');
    expect(props()).toMatchObject({
      shell: 'inline',
      open: true,
      closable: false,
      rail: 'none',
      renameMode: 'inline',
      modelTooltip: 'Change in Mingo → Customization',
      contextPicker: { fromBuilder: true },
    });
    // A same-tab navigation from a thread card reports a close: ignored.
    expect(() => (props().onOpenChange as (open: boolean) => void)(false)).not.toThrow();

    // The model is Mingo's own setting: its page in Mingo's section (CU-17tkuw6h6eq).
    act(() => (props().onModelClick as () => void)());
    expect(nav.push).toHaveBeenCalledWith(routes.mingo.customization());
  });

  it("sends the model click to the Settings card's page where Mingo has no section", () => {
    appMode.saas = false;
    try {
      render('/devices/');
      expect(props().modelTooltip).toBe('Change in Settings → AI Settings');
      act(() => (props().onModelClick as () => void)());
      expect(nav.push).toHaveBeenCalledWith(routes.settings.aiSettings({ tab: 'mingo' }));
    } finally {
      appMode.saas = true;
    }
  });

  it("leaves the bottom safe-area inset to the phone shell's layout root, keeps its own on the web", () => {
    render('/devices/');
    expect(props().safeAreaBottom).toBe(true);

    shell.mobile = true;
    render('/mingo/');
    expect(props().safeAreaBottom).toBe(false);
  });

  it("hands the chat the composer's files for the session's chat, and none while they are off", () => {
    render('/devices/');
    expect(props().openframeAttachments).toBeUndefined();
    const { chat } = surface.value as { chat: { state: unknown } };
    expect(mingoFiles.state).toBe(chat.state);

    mingoFiles.value = { items: [], fromHook: true };
    render('/mingo/');
    expect(props().openframeAttachments).toBe(mingoFiles.value);
  });

  it("lends the pages without a thread its tray's drop once the chat is up, and takes it back", () => {
    const onAddFiles = vi.fn();
    mingoFiles.value = { items: [], onAddFiles };
    panel.loaded = false;
    render('/mingo/');
    // The chat module has not loaded: no zone, as the thread has none yet.
    expect(useDockFileDropStore.getState().addFiles).toBeUndefined();

    panel.loaded = true;
    render('/mingo/');
    expect(useDockFileDropStore.getState().addFiles).toBe(onAddFiles);

    // The files are off.
    mingoFiles.value = undefined;
    render('/mingo/');
    expect(useDockFileDropStore.getState().addFiles).toBeUndefined();

    mingoFiles.value = { items: [], onAddFiles };
    render('/mingo/');
    act(() => root.render(null));
    expect(useDockFileDropStore.getState().addFiles).toBeUndefined();
  });

  it("lights the composer's edge on every route", () => {
    for (const path of ['/mingo/', '/devices/', '/mingo/chat/']) {
      render(path);
      expect(props().composerEdgeLight).toBe(true);
    }
  });

  it("sends a quick action from the chat's row at once, in a new chat", () => {
    render('/mingo/');
    act(() => (props().onQuickActionSend as (text: string) => void)('List every online machine'));
    expect(startNewDialog).toHaveBeenCalledWith({ prompt: 'List every online machine' });

    const playbook = { ref: '/slow-device', start: 'chip' };
    act(() => (props().onQuickActionSend as (text: string, started: object) => void)('/slow-device', playbook));
    expect(startNewDialog).toHaveBeenLastCalledWith({ prompt: '/slow-device', playbook });
    expect(panel.prefillDraft).not.toHaveBeenCalled();
  });

  it('only sends unsaved profile XML for the explicit editor file check', async () => {
    useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]);
    const xml = '<Replace><Item /></Replace>';
    const unregister = registerProfileFileReader(() => xml);
    fileCheck.publish.mockClear();
    try {
      startNewDialog.mockResolvedValueOnce('check-1');
      render('/monitoring/profiles/new/');
      await act(async () => (props().onQuickActionSend as (text: string) => void)(CHECK_PROFILE_FILE));
      expect(startNewDialog).toHaveBeenLastCalledWith({ title: 'Check this file' });
      expect(fileCheck.publish).toHaveBeenCalledExactlyOnceWith(
        'check-1',
        CHECK_PROFILE_FILE_REQUEST,
        { currentPage: { kind: 'OTHER', title: 'New Configuration Profile' } },
        { windowsMdmProfileXml: xml },
      );
      startNewDialog.mockClear();
      act(() => (props().onQuickActionSend as (text: string) => void)('Summarize this page'));
      expect(startNewDialog).toHaveBeenCalledExactlyOnceWith({ prompt: 'Summarize this page' });

      startNewDialog.mockClear();
      render('/monitoring/profiles/details/');
      await act(async () => (props().onQuickActionSend as (text: string) => void)(CHECK_PROFILE_FILE));
      expect(startNewDialog).not.toHaveBeenCalled();
      expect(fileCheck.publish).toHaveBeenCalledTimes(1);
    } finally {
      unregister();
    }
  });

  it('asks the technician for a file when the editor has no XML and keeps the current chat', async () => {
    useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]);
    const unregister = registerProfileFileReader(() => ' ');
    fileCheck.toast.mockClear();
    try {
      render('/monitoring/profiles/new/');
      await act(async () => (props().onQuickActionSend as (text: string) => void)(CHECK_PROFILE_FILE));
      expect(fileCheck.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Upload or paste an XML file first' }),
      );
      expect(startNewDialog).not.toHaveBeenCalled();
    } finally {
      unregister();
    }
  });

  it('reports a file check that could not start a chat and lets the technician retry', async () => {
    useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]);
    const xml = '<Replace><Item /></Replace>';
    const unregister = registerProfileFileReader(() => xml);
    try {
      startNewDialog.mockResolvedValueOnce(null).mockResolvedValueOnce('check-1');
      render('/monitoring/profiles/new/');
      const checkFile = props().onQuickActionSend as (text: string) => void;

      await act(async () => checkFile(CHECK_PROFILE_FILE));
      expect(fileCheck.toast).toHaveBeenCalledWith({
        title: 'Could not check the profile file',
        description: 'Could not start a chat for the profile file check.',
        variant: 'destructive',
      });
      expect(fileCheck.publish).not.toHaveBeenCalled();

      await act(async () => checkFile(CHECK_PROFILE_FILE));
      expect(fileCheck.publish).toHaveBeenCalledOnce();
    } finally {
      unregister();
    }
  });

  it('starts the profile intent from Profiles and leaves other Monitoring tabs alone', () => {
    render('/monitoring/?tab=policies');
    act(() => (props().onQuickActionSend as (text: string) => void)(OPEN_PROFILE_COMPOSER));
    expect(startNewDialog).not.toHaveBeenCalled();

    render('/monitoring/?tab=profiles');
    act(() => (props().onQuickActionSend as (text: string) => void)(OPEN_PROFILE_COMPOSER));
    expect(startNewDialog).not.toHaveBeenCalled();

    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]));
    act(() => (props().onQuickActionSend as (text: string) => void)(OPEN_PROFILE_COMPOSER));
    expect(startNewDialog).toHaveBeenCalledExactlyOnceWith({ intent: 'CREATE_PROFILE' });
  });

  it("keeps a profile page's quick actions loading until the profiles flag answers", () => {
    useFeatureFlagsStore.getState().reset();
    render('/monitoring/?tab=profiles');
    expect(builder.lastOptions).toMatchObject({ profileQuickActionPage: undefined, profileQuickActionsLoading: true });

    act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]));
    expect(builder.lastOptions).toMatchObject({ profileQuickActionPage: 'list', profileQuickActionsLoading: false });

    render('/devices/');
    expect(builder.lastOptions).toMatchObject({ profileQuickActionPage: undefined, profileQuickActionsLoading: false });
  });

  it("offers the Audit log tab's prompts once the audit log is on, and loading until its flags answer", () => {
    useFeatureFlagsStore.getState().reset();
    render('/logs-page/?tab=audit');
    expect(builder.lastOptions).toMatchObject({ auditQuickActions: undefined, auditQuickActionsLoading: true });

    act(() =>
      useFeatureFlagsStore.getState().setFlags([
        { name: 'audit-log', enabled: true },
        { name: 'data-table-grid', enabled: true },
      ]),
    );
    const auditActions = builder.lastOptions?.auditQuickActions as { label: string }[] | undefined;
    expect(auditActions?.map(action => action.label)).toEqual([
      'Who changed this?',
      'What failed today?',
      'What did Mingo do?',
    ]);
    expect(builder.lastOptions).toMatchObject({ auditQuickActionsLoading: false });

    render('/logs-page/?tab=logs');
    expect(builder.lastOptions).toMatchObject({ auditQuickActions: undefined, auditQuickActionsLoading: false });
  });

  it("hands the chat the audit event card beside Memory's seams", () => {
    render('/devices/');
    expect(hostExtensions.value).toMatchObject({ recordCard: AUDIT_CARD });
  });

  it("draws the session's engine as it is, and is told of the panel's sends", () => {
    render('/devices/');
    const { chat } = surface.value as { chat: { state: unknown } };
    expect(panel.engine).toBe(chat.state);
    expect(props()).not.toHaveProperty('mingoState');
    expect(props()).not.toHaveProperty('mingoDialogCapabilities');
    expect(props().onMessageSent).toEqual(expect.any(Function));
    expect(props()).toMatchObject({ contextPicker: { fromBuilder: true } });
    expect(builder.lastOptions).toHaveProperty('dialogStatusOf');
  });

  describe('per route', () => {
    it('home: a new chat — its own prompt, the model row, the quick actions', () => {
      render('/mingo/');
      expect(props().composerQuickActions).toBe(true);
      // The lib's default: the model row is on every route, so the composer keeps its height.
      expect(props().showModel).toBeUndefined();
      expect(props()).toMatchObject({
        composerPlaceholder: 'Ask Mingo or describe a task…',
        contextMemory: CONTEXT_MEMORY,
      });
      expect(container.querySelector('section')?.className).toContain('max-w-[calc(800px+2*var(--spacing-system-l))]');
    });

    it('every page carries its quick actions', () => {
      for (const pathname of ['/devices/', '/tickets/', '/help-center/tickets/']) {
        render(pathname);
        expect(props().composerQuickActions).toBe(true);
      }
    });

    it('a full-width page carries none: it keeps its height', () => {
      render('/devices/details/file-manager/');
      expect(props().composerQuickActions).toBe(false);
    });

    it('the chat page carries none: its new chat draws them in its empty state', () => {
      setSurface({ activeDialogId: 'd-1' });
      render('/mingo/chat/');
      expect(props().composerQuickActions).toBe(false);
    });

    it('chat: the 760px column and the model row', () => {
      setSurface({ activeDialogId: 'd-1' });
      render('/mingo/chat/');
      expect(props()).toMatchObject({ composerPlaceholder: 'Reply to Mingo…' });
      expect(props().showModel).toBeUndefined();
      expect(container.querySelector('section')?.className).toContain('max-w-[760px]');
    });

    it('any other page: about this page, the memory strip and the model row', () => {
      render('/customers/details/');
      expect(props().showModel).toBeUndefined();
      expect(props()).toMatchObject({
        composerPlaceholder: 'Ask Mingo about this page…',
        contextMemory: CONTEXT_MEMORY,
      });
      expect(container.querySelector('section')?.className).toContain('max-w-[calc(800px+2*var(--spacing-system-l))]');
    });

    it('full-width pages: no memory strip, the model row kept', () => {
      for (const pathname of [
        '/devices/details/remote-desktop/',
        '/devices/details/remote-shell/',
        '/devices/details/file-manager/',
      ]) {
        render(pathname);
        expect(composerRouteOf(pathname)).toBe('full-width');
        expect(props()).toMatchObject({ contextMemory: undefined });
        expect(props().showModel).toBeUndefined();
      }
    });
  });

  describe('Manhattan v2: the chat column beside every page', () => {
    const columnNode = document.createElement('div');
    function renderV2(href: string) {
      const [pathname, search = ''] = href.split('?');
      nav.pathname = pathname;
      nav.search = search;
      act(() =>
        root.render(
          <ManhattanDockContext.Provider value>
            <MingoComposerDock />
          </ManhattanDockContext.Provider>,
        ),
      );
    }
    beforeEach(() => {
      useManhattanCentreStore.setState({
        chatView: 'split',
        compact: false,
        shownMode: null,
        whatToAskInColumn: false,
        threadNode: columnNode,
      });
    });

    // CU-17tkuw68taa: under a page the composer keeps its side inset at every width (it touched the sidebars below
    // 720px of content); only the chat column, which pads it itself, takes it away there. Its loading form alike.
    it.each([
      ['under a page', 'page', undefined, 'always'],
      ['in the chat column', 'column', 'wide', 'wide'],
    ] as const)('insets the composer and its loading form %s', (_name, place, live, loading) => {
      composer.place = place;
      useManhattanCentreStore.setState({ chatView: 'hidden' });
      renderV2('/devices/');
      expect(props().composerInset).toBe(live);
      act(() =>
        root.render(
          <ManhattanDockContext.Provider value>
            <MingoComposerDock held />
          </ManhattanDockContext.Provider>,
        ),
      );
      expect(panel.loading?.inset).toBe(loading);
    });

    it('with no chat open, Start Work holds the column: no thread portalled, a new chat composer, the quick actions', () => {
      renderV2('/devices/');
      expect(props().threadContainer).toBeNull();
      expect(props().composerPlaceholder).toBe(dockViewOf('home').placeholder);
      expect(props().composerQuickActions).toBe(true);
    });

    it("draws no Getting Started block on Start Work, and the tour's block beside a page", () => {
      tour.block = 'getting-started-block';
      setSurface({ activeDialogId: 'tour' });
      renderV2(routes.mingo.home);
      expect(props().aboveComposer).toBeNull();

      renderV2('/devices/');
      expect(props().aboveComposer).toBe('getting-started-block');
    });

    it('a full-height page has the chat beside it too', () => {
      setSurface({ activeDialogId: 'd-1' });
      renderV2('/devices/details/remote-shell/?id=m-1');
      expect(props().threadContainer).toBe(columnNode);
    });

    it('draws the Configuration Profiles chips under the page while the column holds the thread', () => {
      useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]);
      useManhattanCentreStore.setState({ chatView: 'hidden' });
      renderV2('/monitoring/?tab=profiles');
      expect(builder.lastOptions).toMatchObject({ profileQuickActionPage: 'list' });
    });

    it('"Close chat" beside a page lets the chat go and leaves the page alone', () => {
      setSurface({ activeDialogId: 'd-1' });
      renderV2('/devices/');
      expect(props().threadContainer).toBe(columnNode);
      const close = headerActions().find(action => action.label === 'Close chat');
      if (!close) throw new Error('no Close chat');
      act(() => close.onClick());
      expect(panel.startNewChat).toHaveBeenCalledOnce();
      expect(useManhattanCentreStore.getState().chatView).toBe('hidden');
    });

    describe('New Chat beside a page (CU-17tkuw6dvzc)', () => {
      const devicePage = '/devices/details/?id=m-1';

      it('starts the new chat in the column beside the page: no way home, the page kept, its chip in the composer', () => {
        pageChip.node = 'Device: web-01';
        setSurface({ activeDialogId: 'd-1' });
        renderV2(devicePage);
        act(() => useMingoLauncherStore.getState().startNewChat());

        expect(nav.push).not.toHaveBeenCalled();
        expect(panel.startNewChat).toHaveBeenCalledOnce();
        expect(panel.focusComposer).toHaveBeenCalledOnce();
        expect(useManhattanCentreStore.getState().chatView).toBe('split');
        expect(useMingoLauncherStore.getState().dockRequest).toBeNull();

        // The chat state the reset leaves: no chat open, so Start Work holds the column, the page's chip in its composer.
        setSurface();
        renderV2(devicePage);
        expect(props().threadContainer).toBeNull();
        expect(props().composerPlaceholder).toBe(dockViewOf('home').placeholder);
        expect(renderLeading().textContent).toContain('Device: web-01');
      });

      it.each(['hidden', 'full'] as const)('brings the two columns back from %s', chatView => {
        setSurface({ activeDialogId: 'd-1' });
        useManhattanCentreStore.setState({ chatView });
        renderV2(devicePage);
        act(() => useMingoLauncherStore.getState().startNewChat());

        expect(nav.push).not.toHaveBeenCalled();
        expect(panel.startNewChat).toHaveBeenCalledOnce();
        expect(useManhattanCentreStore.getState().chatView).toBe('split');
      });

      it('lets Start Work\'s "What to ask Mingo?" answer go', () => {
        renderV2(devicePage);
        act(() => useManhattanCentreStore.setState({ whatToAskInColumn: true }));
        act(() => useMingoLauncherStore.getState().startNewChat());

        expect(nav.push).not.toHaveBeenCalled();
        expect(useManhattanCentreStore.getState().whatToAskInColumn).toBe(false);
      });

      it('goes home in one column, as before', () => {
        setSurface({ activeDialogId: 'd-1' });
        useManhattanCentreStore.setState({ compact: true });
        renderV2(devicePage);
        act(() => useMingoLauncherStore.getState().startNewChat());

        expect(nav.push).toHaveBeenCalledWith(routes.mingo.home);
        expect(panel.startNewChat).not.toHaveBeenCalled();
      });

      it.each([
        ['on a phone', false],
        ['before the viewport is known', undefined],
      ] as const)('goes home %s, as before', (_name, mdUp) => {
        viewport.mdUp = mdUp;
        setSurface({ activeDialogId: 'd-1' });
        renderV2(devicePage);
        act(() => useMingoLauncherStore.getState().startNewChat());

        expect(nav.push).toHaveBeenCalledWith(routes.mingo.home);
        expect(panel.startNewChat).not.toHaveBeenCalled();
      });
    });

    it('answers Start Work\'s "What to ask Mingo?" in the column, once per request', () => {
      renderV2('/devices/');
      act(() => useManhattanCentreStore.setState({ whatToAskInColumn: true }));
      expect(panel.showWhatToAsk).toHaveBeenCalledOnce();
      expect(props().threadContainer).toBe(columnNode);
      renderV2('/devices/');
      expect(panel.showWhatToAsk).toHaveBeenCalledOnce();
    });

    describe("a chat's own page (CU-17tkuw66n0m)", () => {
      const pageNode = document.createElement('div');

      it('shows the thread beside a page and on the chat page in one column node: it never remounts', () => {
        setSurface({ activeDialogId: 'd-1' });
        useChatPageNodeStore.setState({ node: null, threadReady: false });
        renderV2('/devices/');
        expect(props().threadContainer).toBe(columnNode);
        // "Close page" goes here: the chat page lets the thread in one commit after it arrives
        // (its layout effect). The thread waits in the column meanwhile.
        useChatPageNodeStore.setState({ node: pageNode });
        renderV2('/mingo/chat/?id=d-1');
        expect(props().threadContainer).toBe(columnNode);
        act(() => useChatPageNodeStore.setState({ threadReady: true }));
        expect(props().threadContainer).toBe(columnNode);
        act(() => useChatPageNodeStore.setState({ node: null, threadReady: false }));
        renderV2('/devices/');
        expect(props().threadContainer).toBe(columnNode);
        expect(panel.threadMounts).toBe(1);
      });

      it("from Mingo's home, lets the thread into the column once the page lets it in, never into the page", () => {
        setSurface({ activeDialogId: 'd-1' });
        useChatPageNodeStore.setState({ node: null, threadReady: false });
        renderV2('/mingo/');
        expect(props().threadContainer).toBeNull();
        useChatPageNodeStore.setState({ node: pageNode });
        renderV2('/mingo/chat/?id=d-1');
        // The page's skeleton is up (the page column): no thread behind it yet.
        expect(props().threadContainer).toBeNull();
        act(() => useChatPageNodeStore.setState({ threadReady: true }));
        expect(props().threadContainer).toBe(columnNode);
        expect(panel.threadMounts).toBe(1);
      });

      it('on a phone keeps the thread on the chat page itself', () => {
        viewport.mdUp = false;
        setSurface({ activeDialogId: 'd-1' });
        useChatPageNodeStore.setState({ node: pageNode, threadReady: true });
        renderV2('/mingo/chat/?id=d-1');
        expect(props().threadContainer).toBe(pageNode);
      });

      it("the tour block's × leaves the chat page, as the chat's own close does", () => {
        setSurface({ activeDialogId: 'd-1' });
        useMingoSheetStore.setState({ lastPage: '/devices/' });
        useChatPageNodeStore.setState({ node: pageNode, threadReady: true });
        renderV2('/mingo/chat/?id=d-1');
        act(() => tour.input?.onClose?.());
        expect(nav.push).toHaveBeenCalledWith('/devices/');
        expect(useManhattanCentreStore.getState().chatView).toBe('split');
      });
    });
  });

  // Compact is the engine's dialog action (the chat's ⋯), never a button under the input.
  it('puts no Compact under the input', () => {
    setSurface({ activeDialogId: 'd-1' });
    render('/mingo/chat/');
    expect(props().composerFooterActions).toBeUndefined();
    expect(props().composerMenuItems).toBeUndefined();
  });

  it("opens the chat's model menu from the composer's model name only", () => {
    const menu: ModelMenu = {
      disabled: false,
      groups: [{ items: [{ id: 'chat-model-default', label: 'Use Default Model' }] }],
    };
    setSurface({ activeDialogId: 'a', modelMenu: menu });
    render('/mingo/chat/');

    expect(props().composerModelMenu).toBe(menu);
    expect(props().chatMenuExtraItems).toBeUndefined();
    expect(props().composerMenuItems).toBeUndefined();
    expect(props().onModelClick).toBeUndefined();
    expect(props().modelTooltip).toBeUndefined();
    expect(props().modelLoading).toBe(false);
  });

  // CU-17tkuw6fzqm: after a reload the flag is read after the chat mounts; the row keeps the picker's
  // height and draws no fallback name until it answers.
  it("draws the model row's loading form while the chat's model is read", () => {
    const placeholder: ModelMenu = { disabled: true, groups: [] };
    setSurface({
      activeDialogId: 'a',
      modelSelection: { gate: 'loading', current: null, contextSize: null, menu: placeholder, loading: true },
    });
    render('/tickets/');

    expect(props().modelLoading).toBe(true);
    expect(props().composerModelMenu).toBe(placeholder);
    expect(props().onModelClick).toBeUndefined();
  });

  // MISSING 3.6-3.8: the thread on the chat page is the session's, with everything the
  // classic panel drew in it.
  it("portals the session's thread: mention and context chips, paging, Stop", () => {
    useChatPageNodeStore.setState({ node: document.createElement('div') });
    setSurface({ activeDialogId: 'd-1' });
    render('/mingo/chat/');
    expect(props()).toMatchObject({
      renderRecordChip: RENDER_MENTION,
      renderContextItem: RENDER_CONTEXT_ITEM,
    });
    expect(panel.engine).toMatchObject({
      activeDialogId: 'd-1',
      hasMoreMessages: true,
      loadMoreMessages,
      actions,
      displayApprovalTypes,
      stopMessage,
    });
  });

  // MISSING 5.7: the native shells keep identity off (AppShell's latch); the dock obeys it.
  it("hands the session's identity latch to its own identity provider", () => {
    render('/devices/');
    expect(identity.enabled).toBe(true);

    setSurface({ identityEnabled: false });
    render('/devices/');
    expect(identity.enabled).toBe(false);
  });

  // Figma `chat/dock` (node 4368:14042): the page's background under the composer across the
  // column, and a fade into it over the page above, on every page.
  it.each(['/devices/', '/mingo/', '/scripts/new/'])('lays the composer on its ground on %s', pathname => {
    render(pathname);
    const ground = container.querySelector('[data-testid="mingo-composer-dock-ground"]');
    const classes = ground?.className.split(' ') ?? [];
    expect(classes).toEqual(
      expect.arrayContaining([
        'bg-ods-bg',
        'pointer-events-auto',
        'before:bottom-full',
        'before:h-[var(--spacing-system-xlf)]',
        'before:from-transparent',
        'before:to-ods-bg',
        'before:pointer-events-none',
      ]),
    );
    // The ground spans the column; the composer is centred on it at the route's width.
    expect(ground?.querySelector('section')?.className).toContain('mx-auto');
  });

  describe('on a phone', () => {
    // The ground, which the phone rule hides with the composer on it.
    const section = () => container.querySelector('[data-testid="mingo-composer-dock-ground"]');

    it('draws no composer under a page, below md only, still mounted', () => {
      viewport.mdUp = false;
      render('/scripts/new/');
      expect(section()?.className).toContain('max-md:hidden');
      expect(section()?.className.split(' ')).not.toContain('hidden');
      render('/devices/details/remote-desktop/');
      expect(section()?.className).toContain('max-md:hidden');
      expect(panel.mounts).toBe(1);
    });

    it("keeps it on Mingo's home, the chat page and under the chat over the page", () => {
      render('/mingo/');
      expect(section()?.className).not.toContain('max-md:hidden');

      setSurface({ activeDialogId: 'd-1' });
      render('/mingo/chat/');
      expect(section()?.className).not.toContain('max-md:hidden');

      useMingoSheetStore.setState({ open: true });
      render('/scripts/new/');
      expect(section()?.className).not.toContain('max-md:hidden');
    });

    it("stays under v2's chat list, a panel over the page and its scrim (the composer does not step out)", () => {
      nav.pathname = '/mingo/';
      nav.search = '';
      act(() =>
        root.render(
          <ManhattanDockContext.Provider value>
            <MingoComposerDock />
          </ManhattanDockContext.Provider>,
        ),
      );
      expect(section()?.className).not.toContain('max-md:hidden');
      act(() => useMingoSheetStore.getState().showList());
      expect(section()?.className).not.toContain('max-md:hidden');
      act(() => useMingoSheetStore.getState().hideList());
      expect(section()?.className).not.toContain('max-md:hidden');
    });

    it('takes a draft to a new chat, where it has no composer of its own', () => {
      viewport.mdUp = false;
      render('/incidents/');
      act(() => useMingoLauncherStore.getState().draftToMingo({ text: 'Fix the disk space incident' }));
      expect(nav.push).toHaveBeenCalledWith(routes.mingo.home);
      expect(panel.prefillDraft).not.toHaveBeenCalled();
      render('/mingo/');
      expect(panel.prefillDraft).toHaveBeenCalledTimes(1);
      expect(useMingoSheetStore.getState().open).toBe(false);
    });

    it('opens a chat on its page, never over the page', () => {
      viewport.mdUp = false;
      render('/devices/');
      act(() => useMingoLauncherStore.getState().openDialog('d-7'));
      expect(nav.push).toHaveBeenCalledWith(routes.mingo.chat('d-7'));
      expect(selectDialog).not.toHaveBeenCalled();
      expect(useMingoSheetStore.getState().open).toBe(false);
    });

    it("draws no actions in the chat header: the top bar's Mingo button is its ×", () => {
      viewport.mdUp = false;
      setSurface({ activeDialogId: 'a' });
      useMingoSheetStore.setState({ lastPage: '/devices/' });
      render('/mingo/chat/');
      expect(props().threadHeaderActions).toBeUndefined();
    });
  });

  describe('while the chat is not up', () => {
    it('holds its place with the composer, locked, before the session', () => {
      setSurface({ enabled: false });
      render('/devices/');

      expect(panel.props).toBeNull();
      expect(panel.loading).toMatchObject({ lock: { placeholder: 'Ask Mingo about this page…' } });
      expect(container.textContent).toBe('quick actions loadinglocked composer');
    });

    it("heads the locked composer with the page's chip, as the chat will: the dock does not grow when it lands", () => {
      setSurface({ enabled: false });
      pageChip.node = <span>Devices</span>;
      render('/devices/');
      const node = document.createElement('div');
      container.appendChild(node);
      const leadingRoot = createRoot(node);
      leadingRoots.push(leadingRoot);
      act(() => leadingRoot.render(panel.loading?.contextLeading as ReactNode));
      expect(node.textContent).toBe('Devices');
    });

    it('is its loading form while the landing page is held, with no chat running', () => {
      nav.pathname = '/mingo/';
      nav.search = '';
      act(() => root.render(<MingoComposerDock held />));
      expect(panel.props).toBeNull();
      expect(panel.loading).toMatchObject({ lock: { placeholder: 'Ask Mingo or describe a task…' } });
    });

    // CU-17tkuw65g9r: the server has neither the saved recent context (localStorage) nor the page a
    // chat page was opened from (sessionStorage); the browser has both before its first render.
    describe('hydrating the server markup', () => {
      const RECENT: ContextRefWithLabel[] = [{ type: 'ORGANIZATION', id: 'o-1', label: 'Acme' }];

      /** The server's markup with nothing saved, then a hydration in a browser that holds `client`. */
      function hydrateWith(href: string, client: { recents?: typeof RECENT; chip?: ReactNode }) {
        setSurface({ enabled: false });
        const [pathname, search = ''] = href.split('?');
        nav.pathname = pathname;
        nav.search = search;
        useMingoContextStore.setState({ openView: null, recentViews: [] });
        pageChip.node = null;
        const html = renderToString(<MingoComposerDock />);

        useMingoContextStore.setState({ recentViews: client.recents ?? [] });
        pageChip.node = client.chip ?? null;
        act(() => root.unmount());
        container.innerHTML = html;
        const recoverable = vi.fn();
        act(() => {
          root = hydrateRoot(container, <MingoComposerDock />, { onRecoverableError: recoverable });
        });
        return recoverable;
      }

      afterEach(() => {
        useMingoContextStore.setState({ openView: null, recentViews: [] });
      });

      it('matches with recent context saved, then shows it (the ticket: chat beside Customers)', () => {
        // A page's own chip comes from its URL: the same on both sides, so not part of this case.
        const recoverable = hydrateWith('/customers/', { recents: RECENT });
        expect(recoverable).not.toHaveBeenCalled();
        expect(container.textContent).toContain('1 in context');
      });

      it("matches on a chat page opened from another page, then shows that page's chip", () => {
        const recoverable = hydrateWith('/mingo/chat/?id=d-1', { chip: <span>Customers</span> });
        expect(recoverable).not.toHaveBeenCalled();
        expect(container.textContent).toContain('Customers');
      });

      it('matches on Mingo home with recent context saved, then shows it', () => {
        const recoverable = hydrateWith('/mingo/', { recents: RECENT });
        expect(recoverable).not.toHaveBeenCalled();
        expect(container.textContent).toContain('1 in context');
      });
    });

    // CU-17tkuw6d6en: the chat lands with Mingo's quick actions over its composer; a loading form without them
    // shrank the dock by their row for the frames the chat module took to load, and grew it back.
    it("draws Mingo's quick actions over the locked composer while the chat module loads, as the chat will", () => {
      panel.loaded = false;
      render('/mingo/');
      expect(container.textContent).toContain('locked composer');
      expect(container.textContent).toContain('quick actions loading');
    });

    it('draws none while the chat module loads on the chat page, whose chat draws none over its composer', () => {
      panel.loaded = false;
      render('/mingo/chat/?id=d-1');
      expect(container.textContent).toContain('locked composer');
      expect(container.textContent).not.toContain('quick actions loading');
    });

    // CU-17tkuw6dfxm: a reload bringing the tab's chat back beside the page: the column draws the chat on its way, and
    // the chat draws no quick actions over its composer then, so its loading form draws none either.
    describe('while a reload brings the chat back beside the page', () => {
      // The tab's chat, as the reload finds it (`useChatBehindPage` selects it and settles the restore).
      beforeEach(() => window.sessionStorage.setItem('of.mingo-chat-behind-page', 'd-1'));
      afterEach(() => {
        window.sessionStorage.clear();
        useManhattanCentreStore.setState({ restoringDialogId: null, chatView: 'split' });
      });
      // The v2 centre is what reads the restore (two columns): the dock in its context.
      function renderV2(pathname: string) {
        nav.pathname = pathname;
        nav.search = '';
        act(() =>
          root.render(
            <ManhattanDockContext.Provider value>
              <MingoComposerDock />
            </ManhattanDockContext.Provider>,
          ),
        );
      }

      it('draws none while the chat module loads', () => {
        panel.loaded = false;
        useManhattanCentreStore.setState({
          restoringDialogId: 'd-1',
          compact: false,
          shownMode: null,
          chatView: 'split',
        });
        renderV2('/devices/');
        expect(container.textContent).toContain('locked composer');
        expect(container.textContent).not.toContain('quick actions loading');
      });

      it('draws none before the session is up', () => {
        setSurface({ enabled: false });
        useManhattanCentreStore.setState({
          restoringDialogId: 'd-1',
          compact: false,
          shownMode: null,
          chatView: 'split',
        });
        renderV2('/devices/');
        expect(container.textContent).not.toContain('quick actions loading');
      });

      it('draws them under the page when the chat column was closed: the chat waits behind it', () => {
        panel.loaded = false;
        useManhattanCentreStore.setState({
          restoringDialogId: 'd-1',
          compact: false,
          shownMode: null,
          chatView: 'hidden',
        });
        renderV2('/devices/');
        expect(container.textContent).toContain('quick actions loading');
      });

      // CU-17tkuw6ft7c: Mingo's home is never split, so a restore still pending when the user goes there leaves its row.
      it('draws them on Mingo home while the dock is held', () => {
        panel.loaded = false;
        useManhattanCentreStore.setState({
          restoringDialogId: 'd-1',
          compact: false,
          shownMode: null,
          chatView: 'split',
        });
        nav.pathname = '/mingo/';
        nav.search = '';
        act(() =>
          root.render(
            <ManhattanDockContext.Provider value>
              <MingoComposerDock held />
            </ManhattanDockContext.Provider>,
          ),
        );
        expect(container.textContent).toContain('quick actions loading');
      });

      it('draws them on Mingo home before the session is up', () => {
        panel.loaded = false;
        setSurface({ enabled: false });
        useManhattanCentreStore.setState({
          restoringDialogId: 'd-1',
          compact: false,
          shownMode: null,
          chatView: 'split',
        });
        renderV2('/mingo/');
        expect(container.textContent).toContain('quick actions loading');
      });
    });

    // CU-17tkuw6ft7b: a message sent into the chat a reload brings back went with it when the chat turned out to be
    // gone. Until its record says it is there, the composer takes none, in every layout.
    describe('while the chat a reload brings back is unconfirmed', () => {
      beforeEach(() => window.sessionStorage.setItem('of.mingo-chat-behind-page', 'd-1'));
      afterEach(() => {
        window.sessionStorage.clear();
        useManhattanCentreStore.setState({ restoringDialogId: null, restorePendingId: null, quietNotFoundId: null });
      });

      it('locks the composer with its own prompt, and the tour chips with it, until the restore settles', () => {
        render('/devices/');
        expect(selectDialog).toHaveBeenCalledWith('d-1');
        const placeholder = props().composerPlaceholder;
        expect(placeholder).toBeTruthy();
        expect(props().composerLock).toEqual({ placeholder });
        expect(tour.input?.held).toBe(true);

        act(() => useManhattanCentreStore.setState({ restorePendingId: null }));
        expect(props().composerLock).toBeNull();
        expect(tour.input?.held).toBe(false);
      });

      it("frees Mingo's home entered before the restore settles: a new chat there (CU-17tkuw6ft7c)", () => {
        render('/devices/');
        expect(useManhattanCentreStore.getState().restorePendingId).toBe('d-1');
        render('/mingo/');
        expect(useManhattanCentreStore.getState().restorePendingId).toBe('d-1');
        expect(props().composerLock).toBeNull();
        expect(tour.input?.held).toBe(false);
      });

      it("never locks Mingo's home or the chat page, which bring nothing back", () => {
        for (const href of ['/mingo/', '/mingo/chat/?id=d-2']) {
          render(href);
          expect(props().composerLock).toBeNull();
          expect(tour.input?.held).toBe(false);
        }
      });
    });

    // CU-17tkuw6d6en: with the model picker on, the live model row is its 24px trigger, taller than the bar.
    describe("the model row's height", () => {
      const modelRow = () => container.querySelector('[data-testid="mingo-dock-loading-model-row"]');

      it("holds the picker's height while the flag is on", () => {
        useFeatureFlagsStore.setState({ flags: { [MINGO_MODEL_FLAG]: true }, isLoaded: true });
        setSurface({ enabled: false });
        render('/devices/');
        expect(modelRow()?.className).toContain('min-h-6');
      });

      it('holds it while the flag is not read yet', () => {
        setSurface({ enabled: false });
        render('/devices/');
        expect(modelRow()?.className).toContain('min-h-6');
      });

      it("keeps the bar's height when the flag is off: the live row is the model's name", () => {
        useFeatureFlagsStore.setState({ flags: { [MINGO_MODEL_FLAG]: false }, isLoaded: true });
        setSurface({ enabled: false });
        render('/devices/');
        expect(modelRow()).not.toBeNull();
        expect(modelRow()?.className).not.toContain('min-h-6');
      });
    });

    it('keeps it until the chat module has loaded, then hands over — and tells the chat page', () => {
      panel.loaded = false;
      render('/mingo/');
      expect(panel.loading).toMatchObject({ lock: { placeholder: 'Ask Mingo or describe a task…' } });
      expect(container.textContent).toContain('locked composer');
      expect(useChatPageNodeStore.getState().chatMounted).toBe(false);

      panel.loaded = true;
      render('/mingo/');
      expect(container.textContent).not.toContain('locked composer');
      expect(useChatPageNodeStore.getState().chatMounted).toBe(true);

      act(() => root.unmount());
      root = createRoot(container);
      expect(useChatPageNodeStore.getState().chatMounted).toBe(false);
    });
  });

  it('shows "Mingo is unavailable" with a retry when the chat crashes, not a blank shell', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    setSurface({ error: new Error('boom') });
    render('/devices/');
    expect(container.textContent).toContain('Mingo is unavailable right now.');
    expect(panel.props).toBeNull();

    setSurface();
    act(() => container.querySelector('button')?.click());
    expect(panel.props).not.toBeNull();
    expect(container.textContent).not.toContain('Mingo is unavailable');
  });

  describe('launchers', () => {
    it('publishes itself to the launcher store while mounted', () => {
      render('/devices/');
      expect(useMingoLauncherStore.getState().dockMounted).toBe(true);
      act(() => root.unmount());
      root = createRoot(container);
      expect(useMingoLauncherStore.getState().dockMounted).toBe(false);
    });

    it('Fix with Mingo: a new chat with the draft, in the composer under the page it was raised on', () => {
      render('/incidents/');
      const draft = { text: 'Fix the disk space incident' };
      act(() => useMingoLauncherStore.getState().draftToMingo(draft));

      expect(nav.push).not.toHaveBeenCalled();
      expect(panel.prefillDraft).toHaveBeenCalledTimes(1);
      expect(panel.prefillDraft).toHaveBeenCalledWith(draft);
      expect(useMingoLauncherStore.getState().dockRequest).toBeNull();
      // The composer is on screen: nothing rises over the page.
      expect(useMingoSheetStore.getState().open).toBe(false);
    });

    it('Fix with Mingo from a chat page: goes home, then the draft there', () => {
      render('/mingo/chat/');
      const draft = { text: 'Fix the disk space incident' };
      act(() => useMingoLauncherStore.getState().draftToMingo(draft));

      expect(nav.push).toHaveBeenCalledTimes(1);
      expect(nav.push).toHaveBeenCalledWith(routes.mingo.home);
      expect(panel.prefillDraft).not.toHaveBeenCalled();

      render('/mingo/');
      expect(panel.prefillDraft).toHaveBeenCalledWith(draft);
    });

    it('opens an existing chat over the page, home included, and on its own page from the chat page', () => {
      render('/devices/');
      act(() => useMingoLauncherStore.getState().openDialog('b'));
      expect(selectDialog).toHaveBeenCalledWith('b');
      expect(useMingoSheetStore.getState().open).toBe(true);
      expect(nav.push).not.toHaveBeenCalled();
      expect(useMingoLauncherStore.getState().dockRequest).toBeNull();

      act(() => useMingoSheetStore.setState({ open: false }));
      render('/mingo/');
      act(() => useMingoLauncherStore.getState().openDialog('c'));
      expect(selectDialog).toHaveBeenCalledWith('c');
      expect(useMingoSheetStore.getState().open).toBe(true);
      expect(nav.push).not.toHaveBeenCalled();

      act(() => useMingoSheetStore.setState({ open: false }));
      render('/mingo/chat/');
      act(() => useMingoLauncherStore.getState().openDialog('d'));
      expect(nav.push).toHaveBeenCalledWith(routes.mingo.chat('d'));
      expect(useMingoSheetStore.getState().open).toBe(false);
    });

    it('New chat from a chat page: home first, the reset only there — the page never draws the empty chat', () => {
      render('/mingo/chat/');
      act(() => useMingoLauncherStore.getState().startNewChat());

      expect(nav.push).toHaveBeenCalledWith(routes.mingo.home);
      expect(panel.startNewChat).not.toHaveBeenCalled();

      render('/mingo/');
      expect(panel.startNewChat).toHaveBeenCalledTimes(1);
    });

    it('start a new chat: already on home, stays there', () => {
      render('/mingo/');
      act(() => useMingoLauncherStore.getState().startNewChat());
      expect(panel.startNewChat).toHaveBeenCalledTimes(1);
      expect(nav.push).not.toHaveBeenCalled();
    });

    it('Meet Mingo: the prompt is sent in a new chat', () => {
      render('/onboarding/');
      act(() => useMingoLauncherStore.getState().sendToMingo('What can you do?'));
      expect(startNewDialog).toHaveBeenCalledWith({ prompt: 'What can you do?' });
      expect(useMingoLauncherStore.getState().dockRequest).toBeNull();
    });

    it('Generate with AI: the intent chat is created at once, from the page it was raised on', () => {
      render('/scripts/');
      act(() => useMingoLauncherStore.getState().startIntentChat('CREATE_SCRIPT'));
      expect(startNewDialog).toHaveBeenCalledWith({ intent: 'CREATE_SCRIPT' });
      expect(nav.push).not.toHaveBeenCalledWith(routes.mingo.home);
      expect(useMingoLauncherStore.getState().dockRequest).toBeNull();
    });
  });
});
