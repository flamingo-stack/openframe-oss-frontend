/**
 * Mingo's home, a new chat: the greeting, and "What to ask?" (the hub's `/what-can-you-do`) under it, which asks the
 * dock to send it in a new chat, both in Mingo's colours.
 * On a phone reached from a page, "Chats" leads back to it, the chat list open over it as it was left.
 */

import { LoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { useDockFileDropStore } from '@/app/components/mingo-shell/dock-file-drop';
import { useMingoSheetStore } from '@/app/components/mingo-shell/mingo-sheet-store';
import { MingoNewChat } from './mingo-new-chat';

const { router, viewport } = vi.hoisted(() => ({
  router: { back: vi.fn(), push: vi.fn() },
  viewport: { mdUp: true as boolean | undefined },
}));
/** What the hub pins, by name; empty: nothing. */
let pinned = ['What can you do?'];
/** The hub has not answered yet: what it pins is not known. */
let pinnedLoading = false;
vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', async importOriginal => ({
  ...(await importOriginal<object>()),
  usePinnedCommands: () => ({
    commands: pinned.map((label, index) => ({
      id: index === 0 ? 'what-can-you-do' : `pinned-${index}`,
      label,
      playbook: '/what-can-you-do',
    })),
    loading: pinnedLoading,
  }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
// The agent's mark, as the identity draws it: which agent, and where.
vi.mock('@flamingo-stack/openframe-frontend-core/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  AgentMark: ({ agent, className }: { agent: string; className?: string }) => (
    <span data-agent-mark={agent} className={className} />
  ),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useMdUp: () => viewport.mdUp,
}));

vi.mock('@/app/(auth)/auth/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { user: { firstName: string } }) => unknown) =>
    selector({ user: { firstName: 'Ann' } }),
}));
// 09:30 local time.
vi.mock('@/app/hooks/use-now', () => ({ useNow: () => new Date(2026, 9, 16, 9, 30).getTime() }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  router.back.mockClear();
  router.push.mockClear();
  viewport.mdUp = true;
  useMingoSheetStore.setState({ outsidePage: null, newChatPage: null, listOpen: false, listAfterNavigation: false });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  pinned = ['What can you do?'];
  pinnedLoading = false;
  useDockFileDropStore.setState({ addFiles: undefined });
  act(() => root.unmount());
  container.remove();
});

describe('MingoNewChat', () => {
  it('draws no "What to ask?" when the hub pins nothing', () => {
    pinned = [];
    act(() => root.render(<MingoNewChat />));
    expect([...container.querySelectorAll('a, button')].some(el => el.textContent === 'What can you do?')).toBe(false);
    // The catalog has answered: nothing is held for an entry that is not coming.
    expect(container.querySelector('[data-pinned-place]')).toBeNull();
  });

  it('draws the loading form while the page around it loads, even with the catalog already read', () => {
    act(() =>
      root.render(
        <LoadingScope>
          <MingoNewChat />
        </LoadingScope>,
      ),
    );
    expect(container.querySelector('[data-pinned-place]')).not.toBeNull();
    expect([...container.querySelectorAll('a, button')].some(el => el.textContent === 'What can you do?')).toBe(false);
  });

  it('draws a loading form for each pinned command it knows', () => {
    pinned = ['What can you do?', 'What changed?'];
    act(() =>
      root.render(
        <LoadingScope>
          <MingoNewChat />
        </LoadingScope>,
      ),
    );
    expect(container.querySelectorAll('[data-pinned-place]')).toHaveLength(2);
  });

  it("holds the button's place while the hub's catalog is read, and hands it to the button", () => {
    pinned = [];
    pinnedLoading = true;
    act(() => root.render(<MingoNewChat />));
    // The lib's button skeleton, at the default Button's own height.
    const place = container.querySelector('[data-pinned-place]');
    expect(place?.className).toContain('h-11');
    expect(place?.className).toContain('md:h-12');
    expect([...container.querySelectorAll('a, button')].some(el => el.textContent === 'What can you do?')).toBe(false);

    pinned = ['What can you do?'];
    pinnedLoading = false;
    act(() => root.render(<MingoNewChat />));
    expect(container.querySelector('[data-pinned-place]')).toBeNull();
    expect([...container.querySelectorAll('a, button')].some(el => el.textContent === 'What can you do?')).toBe(true);
  });

  it('draws "What to ask?" in its loading form as the shell\'s stand-in, so a click there queues nothing', () => {
    useMingoLauncherStore.setState({ dockRequest: null });
    act(() => root.render(<MingoNewChat live={false} />));
    expect(container.querySelector('[data-pinned-place]')).not.toBeNull();
    expect([...container.querySelectorAll('a, button')].some(el => el.textContent === 'What can you do?')).toBe(false);
    expect(useMingoLauncherStore.getState().dockRequest).toBeNull();

    // No such command: nothing is held for it there either.
    pinned = [];
    act(() => root.render(<MingoNewChat live={false} />));
    expect(container.querySelector('[data-pinned-place]')).toBeNull();
  });

  it('greets, and asks "What to ask?" under the label the hub names it, sent by the dock in a new chat', () => {
    act(() => root.render(<MingoNewChat />));
    expect(container.querySelector('h1')?.textContent).toBe('Morning, Ann');

    const button = [...container.querySelectorAll('button')].find(b => b.textContent === 'What can you do?');
    useMingoLauncherStore.setState({ dockRequest: null });
    act(() => button?.click());
    expect(useMingoLauncherStore.getState().dockRequest).toEqual({
      kind: 'prompt',
      prompt: 'What can you do?',
      playbook: { ref: '/what-can-you-do', start: 'chip' },
    });
  });

  it("marks the greeting and the button with Mingo's identity, as every Mingo icon", () => {
    act(() => root.render(<MingoNewChat />));
    const heading = container.querySelector('h1')?.parentElement;
    const link = [...container.querySelectorAll('button')].find(a => a.textContent === 'What can you do?');
    expect(heading?.querySelector('[data-agent-mark="mingo"]')).not.toBeNull();
    expect(link?.querySelector('[data-agent-mark="mingo"]')).not.toBeNull();
    // No glyph of its own: the identity is the one icon.
    expect(container.querySelectorAll('svg')).toHaveLength(0);
  });

  it('leads a phone back to the page it came from, with the chat list it was opened from over it', () => {
    window.history.replaceState(null, '', '/mingo');
    viewport.mdUp = false;
    useMingoSheetStore.setState({ newChatPage: '/devices' });
    act(() => root.render(<MingoNewChat />));
    const trail = container.querySelector('nav');
    expect(trail?.textContent).toBe('Chats/New chat');
    const chats = trail?.querySelector('a');
    // No history entry to go back to in jsdom: the page it came from takes this one's place.
    act(() => chats?.click());
    expect(window.location.pathname).toBe('/devices');
    // The list opens once that page is on screen: "Start New Chat" and the chats, as it was left.
    expect(useMingoSheetStore.getState().listAfterNavigation).toBe(true);
    useMingoSheetStore.getState().navigated();
    expect(useMingoSheetStore.getState().listOpen).toBe(true);
  });

  it("takes files dropped anywhere on it into the composer's tray, as an open chat's thread does", () => {
    const addFiles = vi.fn();
    useDockFileDropStore.setState({ addFiles });
    act(() => root.render(<MingoNewChat />));
    const page = container.firstElementChild as HTMLElement;
    // Over the greeting, not only the page's own box: the drag enters through a child.
    const greeting = container.querySelector('h1') as HTMLElement;
    const file = new File(['disk full'], 'disk.log', { type: 'text/plain' });

    act(() => greeting.dispatchEvent(dragEvent('dragenter', [file])));
    expect(page.querySelector('[data-testid="openframe-drop-overlay"]')).not.toBeNull();

    act(() => greeting.dispatchEvent(dragEvent('drop', [file])));
    expect(addFiles).toHaveBeenCalledWith([file]);
    expect(page.querySelector('[data-testid="openframe-drop-overlay"]')).toBeNull();
  });

  it('is no drop zone while the dock takes no files (its chat not up, or attachments off)', () => {
    act(() => root.render(<MingoNewChat />));
    const greeting = container.querySelector('h1') as HTMLElement;
    const drop = dragEvent('dragenter', [new File(['x'], 'x.log')]);
    act(() => greeting.dispatchEvent(drop));
    expect(container.querySelector('[data-testid="openframe-drop-overlay"]')).toBeNull();
    // Left to the browser.
    expect(drop.defaultPrevented).toBe(false);
  });

  it('has no breadcrumbs on a desktop, nor on a phone that did not start the chat over a page', () => {
    useMingoSheetStore.setState({ newChatPage: '/devices' });
    act(() => root.render(<MingoNewChat />));
    expect(container.querySelector('nav')).toBeNull();

    viewport.mdUp = false;
    useMingoSheetStore.setState({ outsidePage: '/devices', newChatPage: null });
    act(() => root.render(<MingoNewChat />));
    expect(container.querySelector('nav')).toBeNull();
  });
});

/** A drag carrying `files`: jsdom has no DragEvent, and React reads `dataTransfer` off the native event. */
function dragEvent(type: string, files: File[]): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files, dropEffect: 'none' } });
  return event;
}
