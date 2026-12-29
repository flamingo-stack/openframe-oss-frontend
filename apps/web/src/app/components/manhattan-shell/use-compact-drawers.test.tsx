/**
 * The compact top bar's two drawers, over the real sidebars, which own their open state (CU-17tkuw6jczw): the button
 * that opened one closes it, one panel is out at a time, and a drawer closed by any other way is reported.
 */

import { NavigationSidebar } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { NavigationSidebarConfig } from '@flamingo-stack/openframe-frontend-core/types/navigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useManhattanCentreStore } from './manhattan-centre-store';
import { type CompactDrawers, useCompactDrawers } from './use-compact-drawers';

const closeNotifications = vi.fn();
const seen = vi.fn<(drawers: CompactDrawers) => void>();
let container: HTMLDivElement;
let root: Root;

function Shell({ compact, path }: { compact: boolean; path: string }) {
  const drawers = useCompactDrawers({ closeNotifications });
  seen(drawers);
  const chatsDismiss = useManhattanCentreStore(s => s.chatsDismiss);
  const shared: NavigationSidebarConfig = {
    variant: 'grouped',
    items: [{ id: 'devices', label: 'Devices', icon: null, path: '/devices' }],
    collapsed: true,
    onCollapsedChange: () => undefined,
    onNavigate: () => undefined,
    currentPath: path,
    desktopFromMd: true,
    overlay: compact ? 'drawer' : undefined,
  };
  return (
    <>
      <button type="button" data-opener="chats" onClick={() => drawers.toggle('chats')} />
      <button type="button" data-opener="navigation" onClick={() => drawers.toggle('navigation')} />
      <div data-drawer="chats">
        <NavigationSidebar config={{ ...shared, ...drawers.chats, dismissSignal: chatsDismiss }} />
      </div>
      <div data-drawer="navigation">
        <NavigationSidebar config={{ ...shared, ...drawers.navigation }} />
      </div>
    </>
  );
}

const render = ({ compact = true, path = '/a' } = {}) =>
  act(() => root.render(<Shell compact={compact} path={path} />));
/** What the hook returned on its last render. */
const current = () => seen.mock.lastCall?.[0];
const opener = (drawer: string) => container.querySelector<HTMLElement>(`[data-opener="${drawer}"]`);
const click = (drawer: string) =>
  act(() => {
    // As a pointer or Enter does it: the button has the focus.
    opener(drawer)?.focus();
    opener(drawer)?.click();
  });
/** The drawers on screen, next to the one the hook names. */
const out = () => ({
  drawn: ['chats', 'navigation'].filter(
    drawer => !container.querySelector(`[data-drawer="${drawer}"] aside`)?.classList.contains('md:hidden'),
  ),
  named: current()?.openDrawer,
});
const NONE = { drawn: [], named: null };
const only = (drawer: string) => ({ drawn: [drawer], named: drawer });

beforeEach(() => {
  // A window from md up, short of lg: where the compact bar is.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: Number(/min-width:\s*(\d+)/.exec(query)?.[1] ?? Number.POSITIVE_INFINITY) <= 900,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  closeNotifications.mockReset();
  seen.mockReset();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  render();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('useCompactDrawers', () => {
  it.each(['chats', 'navigation'])('opens the %s on the first click and closes it on the second', drawer => {
    expect(out()).toEqual(NONE);
    click(drawer);
    expect(out()).toEqual(only(drawer));
    click(drawer);
    expect(out()).toEqual(NONE);
    click(drawer);
    expect(out()).toEqual(only(drawer));
  });

  it('puts one drawer in place of the other, both ways', () => {
    click('navigation');
    click('chats');
    expect(out()).toEqual(only('chats'));
    click('navigation');
    expect(out()).toEqual(only('navigation'));
  });

  it('closes the notifications when a drawer opens, not when it closes', () => {
    click('navigation');
    expect(closeNotifications).toHaveBeenCalledTimes(1);
    click('navigation');
    expect(closeNotifications).toHaveBeenCalledTimes(1);
    click('chats');
    expect(closeNotifications).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['Escape', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))],
    ['a new page', () => root.render(<Shell compact path="/b" />)],
    ['a window with room for both sidebars', () => root.render(<Shell compact={false} path="/a" />)],
  ])('knows a drawer closed by %s, so the next click opens it', (_, close) => {
    click('navigation');
    act(close);
    expect(current()?.openDrawer).toBeNull();
    render();
    expect(out()).toEqual(NONE);
    click('navigation');
    expect(out()).toEqual(only('navigation'));
  });

  it('knows the chats closed when a chat opened from them', () => {
    click('chats');
    act(() => useManhattanCentreStore.getState().dismissChats());
    expect(out()).toEqual(NONE);
  });

  it('gives the focus back to the button that opened the drawer on screen', () => {
    click('navigation');
    expect(container.querySelector('[data-drawer="navigation"]')?.contains(document.activeElement)).toBe(true);
    click('chats');
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(document.activeElement).toBe(opener('chats'));
  });

  it.each(['chats', 'navigation'])('closes the %s on closeAll', drawer => {
    click(drawer);
    act(() => current()?.closeAll());
    expect(out()).toEqual(NONE);
  });
});
