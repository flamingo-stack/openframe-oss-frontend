/**
 * Start Work, Mingo's home in the Manhattan v2 shell (plan D16): the greeting, "What to ask
 * Mingo?" and "Needs you", no onboarding banner; `live` off, no reads and "Needs you" loading.
 * Also: `/mingo` draws it only in v2, and `/dashboard` leads to it there (plan D15).
 */

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from '@/app/(app)/dashboard/page';
import MingoHomePage from '@/app/(app)/mingo/page';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { ManhattanDockContext } from '@/app/components/manhattan-shell/manhattan-dock-context';
import { useDockFileDropStore } from '@/app/components/mingo-shell/dock-file-drop';
import { routes } from '@/lib/routes';
import { ManhattanStartWork } from './manhattan-start-work';

const { router } = vi.hoisted(() => ({ router: { replace: vi.fn(), push: vi.fn(), back: vi.fn() } }));
/** What the hub pins, by name; empty: nothing. */
let pinned = ['What can you do?'];
/** The hub has not answered yet: what it pins is not known. */
let pinnedLoading = false;
vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', async importOriginal => ({
  ...(await importOriginal<object>()),
  usePinnedCommands: () => ({
    commands: pinned.map(label => ({ id: 'what-can-you-do', label, playbook: '/what-can-you-do' })),
    loading: pinnedLoading,
  }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@flamingo-stack/openframe-frontend-core/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  AgentMark: ({ agent }: { agent: string }) => <span data-agent-mark={agent} />,
}));
vi.mock('@/app/(auth)/auth/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { user: { firstName: string } }) => unknown) =>
    selector({ user: { firstName: 'Ann' } }),
}));
// RBAC (CU-17tkuw6b73x): everything is allowed unless a test denies its permission.
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).allowedBut(denied),
);
vi.mock('@/app/hooks/use-now', () => ({ useNow: () => new Date(2026, 9, 16, 9, 30).getTime() }));
vi.mock('@/app/(app)/dashboard/components/dashboard-content', () => ({
  IntroBanner: () => <p>intro banner</p>,
  default: () => <p>oss dashboard</p>,
}));
vi.mock('./needs-you/needs-you-card', () => ({
  NeedsYouCard: () => <p>needs you live</p>,
  NeedsYouPanel: ({ loading }: { loading?: boolean }) => <p>{loading ? 'needs you loading' : 'needs you'}</p>,
}));
vi.mock('./mingo-dashboard', () => ({ MingoDashboard: () => <p>mingo dashboard</p> }));
vi.mock('./mingo-new-chat', () => ({ MingoNewChat: () => <p>new chat</p> }));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => true,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  router.replace.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  pinned = ['What can you do?'];
  pinnedLoading = false;
  denied.clear();
  useDockFileDropStore.setState({ addFiles: undefined });
  act(() => root.unmount());
  container.remove();
});

describe('ManhattanStartWork', () => {
  it('draws no "What to ask?" when the hub pins nothing', () => {
    pinned = [];
    act(() => root.render(<ManhattanStartWork />));
    expect([...container.querySelectorAll('a, button')].some(el => el.textContent === 'What can you do?')).toBe(false);
    // The catalog has answered: nothing is held for an entry that is not coming.
    expect(container.querySelector('[data-pinned-place]')).toBeNull();
  });

  it("holds the button's place while the hub's catalog is read, and hands it to the button", () => {
    pinned = [];
    pinnedLoading = true;
    act(() => root.render(<ManhattanStartWork />));
    // The lib's button skeleton, at the default Button's own height.
    const place = container.querySelector('[data-pinned-place]');
    expect(place?.className).toContain('h-11');
    expect(place?.className).toContain('md:h-12');
    expect([...container.querySelectorAll('a, button')].some(el => el.textContent === 'What can you do?')).toBe(false);

    pinned = ['What can you do?'];
    pinnedLoading = false;
    act(() => root.render(<ManhattanStartWork />));
    expect(container.querySelector('[data-pinned-place]')).toBeNull();
    expect([...container.querySelectorAll('a, button')].some(el => el.textContent === 'What can you do?')).toBe(true);
  });

  it('greets, asks "What to ask?" under the label the hub names it, then "Needs you", without the onboarding banner', () => {
    act(() => root.render(<ManhattanStartWork />));
    expect(container.querySelector('h1')?.textContent).toBe('Morning, Ann');
    // A request to the dock, never a link to the page: the dock sends it as a prompt, so no empty chat shows first.
    const button = [...container.querySelectorAll('button')].find(b => b.textContent === 'What can you do?');
    useMingoLauncherStore.setState({ dockRequest: null });
    act(() => button?.click());
    expect(useMingoLauncherStore.getState().dockRequest).toEqual({
      kind: 'prompt',
      prompt: 'What can you do?',
      playbook: { ref: '/what-can-you-do', start: 'chip' },
    });
    expect([...container.querySelectorAll('a')].some(a => a.textContent === 'What can you do?')).toBe(false);
    expect(container.textContent).not.toContain('intro banner');
    expect(container.textContent).toContain('needs you live');
  });

  it('without Mingo greets with no Mingo mark, asks nothing of it and still shows "Needs you"', () => {
    act(() => root.render(<ManhattanStartWork />));
    expect(container.querySelector('[data-agent-mark="mingo"]')).not.toBeNull();
    denied.add('MINGO_VIEW');
    act(() => root.render(<ManhattanStartWork key="without" />));
    expect(container.querySelector('h1')?.textContent).toBe('Morning, Ann');
    expect(container.querySelector('[data-agent-mark="mingo"]')).toBeNull();
    expect(container.querySelector('[data-pinned-place]')).toBeNull();
    expect(container.textContent).not.toContain('What can you do?');
    expect(container.textContent).toContain('needs you live');
  });

  it("keeps the dock's room from the first paint, less what <main> makes once it measured the dock", () => {
    act(() => root.render(<ManhattanStartWork />));
    const page = container.firstElementChild as HTMLElement;
    expect(page.className).toContain('[--start-work-dock-reserve:175px]');
    expect(page.className).toContain('md:[--start-work-dock-reserve:195px]');
    expect(page.style.minHeight).toBe(
      'calc(100% - max(0px, var(--start-work-dock-reserve) - var(--composer-dock-inset, 0px)))',
    );
  });

  it('in the chat column, where no dock lies over it, fills the column as before', () => {
    act(() => root.render(<ManhattanStartWork variant="column" />));
    const page = container.firstElementChild as HTMLElement;
    expect(page.className).toContain('min-h-full');
    expect(page.style.minHeight).toBe('');
  });

  it.each([
    ['on the page', 'h1', <ManhattanStartWork key="page" />],
    ['in the chat column', 'h2', <ManhattanStartWork key="column" variant="column" />],
  ])(
    "%s, takes files dropped anywhere on it into the composer's tray, as an open chat's thread does",
    (_, heading, startWork) => {
      const addFiles = vi.fn();
      useDockFileDropStore.setState({ addFiles });
      act(() => root.render(startWork));
      const page = container.firstElementChild as HTMLElement;
      // Over the greeting, not only the page's own box: the drag enters through a child.
      const greeting = container.querySelector(heading) as HTMLElement;
      const file = new File(['disk full'], 'disk.log', { type: 'text/plain' });

      act(() => greeting.dispatchEvent(dragEvent('dragenter', [file])));
      expect(page.querySelector('[data-testid="openframe-drop-overlay"]')).not.toBeNull();

      act(() => greeting.dispatchEvent(dragEvent('drop', [file])));
      expect(addFiles).toHaveBeenCalledWith([file]);
      expect(page.querySelector('[data-testid="openframe-drop-overlay"]')).toBeNull();
    },
  );

  it('is no drop zone while the dock takes no files (its chat not up, or attachments off)', () => {
    act(() => root.render(<ManhattanStartWork />));
    const greeting = container.querySelector('h1') as HTMLElement;
    const drop = dragEvent('dragenter', [new File(['x'], 'x.log')]);
    act(() => greeting.dispatchEvent(drop));
    expect(container.querySelector('[data-testid="openframe-drop-overlay"]')).toBeNull();
    // Left to the browser.
    expect(drop.defaultPrevented).toBe(false);
  });

  it('reads nothing while held: "Needs you" loading', () => {
    act(() => root.render(<ManhattanStartWork live={false} />));
    expect(container.textContent).not.toContain('intro banner');
    expect(container.textContent).toContain('needs you loading');
  });

  it('draws "What to ask?" in its loading form while held, so a click there queues nothing', () => {
    act(() => root.render(<ManhattanStartWork live={false} />));
    expect(container.querySelector('[data-pinned-place]')).not.toBeNull();
    expect([...container.querySelectorAll('a, button')].some(el => el.textContent === 'What can you do?')).toBe(false);

    act(() => root.render(<ManhattanStartWork variant="column" live={false} />));
    expect([...container.querySelectorAll('a, button')].some(el => el.textContent === 'What can you do?')).toBe(false);

    // No such command: nothing is held for it there either.
    pinned = [];
    act(() => root.render(<ManhattanStartWork live={false} />));
    expect(container.querySelector('[data-pinned-place]')).toBeNull();
  });
});

describe('the v2 routes', () => {
  const inShell = (manhattan: boolean, page: ReactNode) => (
    <ManhattanDockContext.Provider value={manhattan}>{page}</ManhattanDockContext.Provider>
  );

  it('/mingo is Start Work in v2 and a new chat otherwise', () => {
    act(() => root.render(inShell(true, <MingoHomePage />)));
    expect(container.querySelector('h1')?.textContent).toBe('Morning, Ann');
    act(() => root.render(inShell(false, <MingoHomePage />)));
    expect(container.textContent).toBe('new chat');
  });

  it('/dashboard leads to Start Work in v2 and stays the dashboard otherwise', () => {
    act(() => root.render(inShell(true, <DashboardPage />)));
    expect(router.replace).toHaveBeenCalledWith(routes.mingo.home);
    expect(container.textContent).toBe('');

    router.replace.mockClear();
    act(() => root.render(inShell(false, <DashboardPage />)));
    expect(router.replace).not.toHaveBeenCalled();
    expect(container.textContent).toBe('mingo dashboard');
  });
});

/** A drag carrying `files`: jsdom has no DragEvent, and React reads `dataTransfer` off the native event. */
function dragEvent(type: string, files: File[]): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files, dropEffect: 'none' } });
  return event;
}
