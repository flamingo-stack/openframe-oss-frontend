/**
 * Where the host's `navigate` sends a link, in order: a mounted document viewer swaps in place, a same-origin address
 * soft-navigates, anything else is left to the lib to open. A record's url carries no doc path, so the address alone has
 * to reach the viewer (contract 3.4): it opens as `/help-center/knowledge-base/<tree path>`, and the navigator
 * registered at that route is what finds the node. Mounted through the app's own layout, so what is proven is what runs.
 */
import { executeNavigationImperative, navLinkTarget } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useDocumentTree, useDocNavigation } from '@flamingo-stack/openframe-frontend-core/components/docs';
import {
  type AssistantRuntime,
  AssistantRuntimeContext,
  type ChatRuntime,
  ChatRuntimeContext,
} from '@flamingo-stack/openframe-frontend-core/contexts';
import { act, type ReactNode, useContext, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShellKind } from '@/lib/platform';

const mocks = vi.hoisted(() => ({ push: vi.fn(), selectNode: vi.fn(), shell: 'web' as ShellKind }));

import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { useAppLinksStore } from './app-links/app-links-store';
import { useManhattanCentreStore } from './manhattan-shell/manhattan-centre-store';

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useRouter: () => ({ push: mocks.push }),
  usePathname: () => '/help-center/knowledge-base',
}));
vi.mock('@/lib/platform', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isMobileShell: () => mocks.shell === 'mobile',
  isDesktopShell: () => mocks.shell === 'desktop',
}));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', () => ({
  useAuthSession: () => ({ isReady: false, isAuthenticated: false }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useEmptyStateConfig: () => ({ config: {}, loaded: false }),
}));
vi.mock('./app-layout', () => ({ AppLayout: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('./mingo-dialog-param-bridge', () => ({ MingoDialogParamBridge: () => null }));
vi.mock('./shell-navigator-registrar', () => ({ ShellNavigatorRegistrar: () => null }));
// The hub's list of legal documents, read with a session this file has not.
vi.mock('@/app/(app)/help-center/legal-documents', () => {
  const documents = [{ docType: 'payment', route: '/payment-terms' }];
  return { useShownLegalDocuments: () => ({ documents, shownTypes: ['payment'], isLoading: false }) };
});
vi.mock('@/app/(app)/mingo/context/open-page-record', () => ({ OpenPageRecord: () => null }));
// The device status gate asks the backend through Relay; the layout's navigation is what this file tests.
vi.mock('./device-status-support-gate', () => ({
  DeviceStatusSupportGate: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const KB = '/help-center/knowledge-base';
const NODES = new Set(['openframe-cli/getting-started/quick-start.md', 'openframe-cli/README.md']);

function Viewer() {
  const docNav = useDocNavigation();
  useEffect(
    () =>
      docNav.register({
        baseRoute: KB,
        findNodeByPath: path => (NODES.has(path) ? ({ path } as never) : null),
        selectNode: mocks.selectNode,
      }),
    [docNav],
  );
  return null;
}

/** The lib's own tree, what `DocsHubPage` runs on the Knowledge Base page. */
function RealTree({ onSelected }: { onSelected: (path: string) => void }) {
  const { selectedPath } = useDocumentTree({ structureEndpoint: '/s', contentEndpoint: '/c', baseRoute: KB });
  useEffect(() => {
    onSelected(selectedPath);
  }, [selectedPath, onSelected]);
  return null;
}

function Probe({ onRuntime }: { onRuntime: (runtime: ChatRuntime | null) => void }) {
  const runtime = useContext(ChatRuntimeContext);
  useEffect(() => onRuntime(runtime));
  return null;
}

let root: Root | null = null;

async function mountNavigation(viewer: ReactNode = <Viewer />) {
  const { default: AppGroupLayout } = await import('../(app)/layout');
  const seen: { runtime: ChatRuntime | null } = { runtime: null };
  root = createRoot(document.createElement('div'));
  await act(async () => {
    root?.render(
      <AppGroupLayout>
        {viewer}
        <Probe
          onRuntime={runtime => {
            seen.runtime = runtime;
          }}
        />
      </AppGroupLayout>,
    );
  });
  const { runtime } = seen;
  const { navigate, openExternal, opensTabs } = runtime?.navigation ?? {};
  if (!runtime || !navigate || !openExternal) throw new Error('no navigation');
  return {
    navigate,
    /** A link as the lib follows it: its one decision, then this app's navigation. */
    follow: (href: string) => executeNavigationImperative({ runtime, href }),
    isNewTab: (href: string) => navLinkTarget(runtime, href).isNewTab,
    openExternal,
    opensTabs,
  };
}

const mount = async (viewer?: ReactNode) => (await mountNavigation(viewer)).navigate;

beforeEach(() => {
  mocks.push.mockReset();
  mocks.selectNode.mockReset();
  mocks.shell = 'web';
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

describe('OpenframeChatRuntimeProvider navigate', () => {
  it('follows an open link in place, never at the launch page', async () => {
    const navigate = await mount();
    const link = 'https://hub.openframe.ai/open/device/view?id=d1';

    expect(navigate({ href: link, path: null })).toBe(true);
    expect(useAppLinksStore.getState().clicked).toMatchObject({ action: 'device/view', params: { id: 'd1' } });
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('swaps the document in place from the address alone', async () => {
    const navigate = await mount();

    expect(navigate({ href: `${KB}/openframe-cli/README.md`, path: null })).toBe(true);
    expect(mocks.selectNode).toHaveBeenCalledWith({ path: 'openframe-cli/README.md' });
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('swaps the real tree the Knowledge Base page runs on, and the address follows', async () => {
    const tree = {
      success: true,
      data: [{ id: 'guide', name: 'Guide', slug: 'guide', path: 'openframe-cli/guide.md', type: 'file' }],
    };
    const response = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => response(tree)),
    );
    const selected: string[] = [];
    const navigate = await mount(<RealTree onSelected={path => selected.push(path)} />);
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });

    await act(async () => {
      expect(navigate({ href: `${KB}/openframe-cli/guide.md`, path: null })).toBe(true);
    });
    expect(selected.at(-1)).toBe('openframe-cli/guide.md');
    expect(window.location.pathname).toBe(`${KB}/openframe-cli/guide.md`);
    expect(mocks.push).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('leaves an address with a fragment or a query to the router: the swap would lose the place it names', async () => {
    const navigate = await mount();
    const target = `${KB}/openframe-cli/getting-started/quick-start.md?from=chat#install`;

    expect(navigate({ href: target, path: null })).toBe(true);
    expect(mocks.selectNode).not.toHaveBeenCalled();
    expect(mocks.push).toHaveBeenCalledWith(target);
  });

  it('takes the doc path a link hands it', async () => {
    const navigate = await mount();

    expect(navigate({ href: 'https://www.flamingo.run/whatever', path: 'openframe-cli/README.md' })).toBe(true);
    expect(mocks.selectNode).toHaveBeenCalledWith({ path: 'openframe-cli/README.md' });
  });

  it('soft-navigates an in-app address the viewer does not hold', async () => {
    const navigate = await mount();

    expect(navigate({ href: `${KB}/not/in/the/tree.md`, path: null })).toBe(true);
    expect(mocks.selectNode).not.toHaveBeenCalled();
    expect(mocks.push).toHaveBeenCalledWith(`${KB}/not/in/the/tree.md`);
  });

  // Manhattan v2: a chat covering the page brings the page a link leads to on screen, a swapped document included.
  it('brings the page on screen for a swapped document, from the address or the path, and for a routed page', async () => {
    const navigate = await mount();
    const requests = () => useManhattanCentreStore.getState().linkedPageRequests;
    const before = requests();

    navigate({ href: `${KB}/openframe-cli/README.md`, path: null });
    navigate({ href: 'https://www.flamingo.run/whatever', path: 'openframe-cli/README.md' });
    navigate({ href: `${KB}/not/in/the/tree.md`, path: null });
    expect(requests()).toBe(before + 3);

    navigate({ href: 'https://www.flamingo.run/blog/openframe-vs-atera', path: null });
    expect(requests()).toBe(before + 3);
  });

  it('leaves a cross-origin address to the lib, which opens it', async () => {
    const navigate = await mount();

    expect(navigate({ href: 'https://www.flamingo.run/blog/openframe-vs-atera', path: null })).toBe(false);
    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.selectNode).not.toHaveBeenCalled();
  });

  describe('a link to a page this app has too', () => {
    const STORY = 'https://www.opensec.ai/stories/nemesis-iis';
    const CVE = 'https://www.opensec.ai/cves/CVE-2026-14457';
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);

    beforeEach(() => open.mockClear());

    it.each([
      ['https://www.flamingo.run/payment-terms#3-plans', '/help-center/legal/payment#3-plans'],
      ['https://www.flamingo.run/trust-center', '/help-center/trust-center'],
      ['https://hub.openframe.ai/roadmap', '/help-center/roadmap'],
    ])('opens %s in the app, in this tab', async (href, expected) => {
      const { follow, isNewTab } = await mountNavigation();

      expect(isNewTab(href)).toBe(false);
      follow(href);
      expect(mocks.push.mock.calls).toEqual([[expected]]);
      expect(open).not.toHaveBeenCalled();
    });

    it('opens a story and a CVE in the app, in this tab', async () => {
      const { follow, isNewTab } = await mountNavigation();

      expect([STORY, CVE].map(isNewTab)).toEqual([false, false]);
      follow(STORY);
      follow(CVE);
      expect(mocks.push.mock.calls).toEqual([
        ['/help-center/stories/detail?slug=nemesis-iis'],
        ['/help-center/cves/detail?slug=CVE-2026-14457'],
      ]);
    });

    it('keeps a page it has not on its own site, in a new tab', async () => {
      const { follow, isNewTab } = await mountNavigation();

      for (const href of ['https://www.opensec.ai/developers', 'https://www.flamingo.run/pricing']) {
        expect(isNewTab(href)).toBe(true);
        follow(href);
        expect(open).toHaveBeenLastCalledWith(href, '_blank', expect.any(String));
      }
      expect(mocks.push).not.toHaveBeenCalled();
    });
  });
});

describe('OpenframeChatRuntimeProvider openExternal', () => {
  // The desktop shell sends a new window's external address to the system browser; in its own window the page would
  // replace the app. The mobile shell has no tabs and opens the address from its own window.
  it.each<{ shell: ShellKind; newWindow: boolean }>([
    { shell: 'web', newWindow: true },
    { shell: 'desktop', newWindow: true },
    { shell: 'mobile', newWindow: false },
  ])('from the $shell app opens an external link in a new window: $newWindow', async ({ shell, newWindow }) => {
    mocks.shell = shell;
    const { openExternal, opensTabs } = await mountNavigation();
    const href = 'https://www.flamingo.run/blog/openframe-vs-atera';
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const assign = vi.fn();
    const location = window.location;
    Object.defineProperty(window, 'location', { value: { ...location, assign }, writable: true, configurable: true });

    openExternal(href);
    expect(open.mock.calls.map(([url, target]) => [url, target])).toEqual(newWindow ? [[href, '_blank']] : []);
    expect(assign.mock.calls).toEqual(newWindow ? [] : [[href]]);
    expect(opensTabs).toBe(newWindow);

    Object.defineProperty(window, 'location', { value: location, writable: true, configurable: true });
    open.mockRestore();
  });
});

describe('OpenframeChatRuntimeProvider open', () => {
  /** What the launcher holds after a page's "ask" surface opened the chat. */
  async function asked(request: Parameters<NonNullable<AssistantRuntime['open']>>[0]) {
    const seen: { assistant: AssistantRuntime | null } = { assistant: null };
    function AssistantProbe() {
      const assistant = useContext(AssistantRuntimeContext);
      useEffect(() => {
        seen.assistant = assistant;
      });
      return null;
    }
    await mount(<AssistantProbe />);
    useMingoLauncherStore.setState({ dockRequest: null });
    seen.assistant?.open?.(request);
    return useMingoLauncherStore.getState().dockRequest;
  }

  it('sends a Help Center question with the playbook it starts', async () => {
    const prompt = 'Where is my data hosted?';
    const playbook = { ref: '/faqs where-is-my-data-hosted', start: 'chip' } as const;
    expect(await asked({ prompt, playbook })).toEqual({ kind: 'prompt', prompt, playbook });
  });

  it('sends a plain question alone, and only opens the chat with none', async () => {
    expect(await asked({ prompt: 'How do I start?' })).toEqual({ kind: 'prompt', prompt: 'How do I start?' });
    await act(async () => root?.unmount());
    expect(await asked({})).toEqual({ kind: 'newChat' });
  });
});
