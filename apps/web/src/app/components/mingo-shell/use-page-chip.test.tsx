import { ColorPaletteIcon, SlidersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { act, type ReactNode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMingoContextStore } from '@/app/(app)/mingo/stores/mingo-context-store';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import type { ComposerRoute } from './mingo-dock-route';
import { useMingoSheetStore } from './mingo-sheet-store';
import { PAGE_OVERVIEW_PROMPT, usePageChip } from './use-page-chip';

// `/me` not read yet holds what a permission guards (the audit log) at its loading answer.
const { access } = vi.hoisted(() => ({ access: { read: true } }));
vi.mock('@/app/hooks/use-permission-gate', async () => ({
  ...(await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
  useFeatureWithView: (feature: FeatureFlagGate) => (access.read ? feature : 'loading'),
}));

// The picker's kinds, as far as the chip reads them; INSIGHT stands for a kind whose module is off.
vi.mock('@/app/(app)/mingo/context/context-sources', () => ({
  MINGO_VIEW_ENTITY_TYPES: [
    { type: 'ORGANIZATION', label: 'Customer' },
    { type: 'DEVICE', label: 'Device' },
  ],
  useMingoViewEntityTypes: () => [
    { type: 'ORGANIZATION', label: 'Customer', icon: null },
    { type: 'DEVICE', label: 'Device', icon: null },
  ],
}));
const { mode } = vi.hoisted(() => ({ mode: { saas: false } }));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => mode.saas,
}));
const location = { pathname: '/devices/', search: '' };
vi.mock('next/navigation', () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
}));

const onAsk = vi.fn();
const probe = { node: null as ReactNode };
function Harness({ route }: { route: ComposerRoute }) {
  const node = usePageChip(route, onAsk);
  useEffect(() => {
    probe.node = node;
  });
  return <>{node}</>;
}

let container: HTMLDivElement;
let root: Root;
const render = (route: ComposerRoute, pathname = '/devices/', search = '') => {
  location.pathname = pathname;
  location.search = search;
  act(() => root.render(<Harness route={route} />));
};
const buttons = () => [...container.querySelectorAll('button')];
const named = (name: string) => buttons().find(button => button.getAttribute('aria-label') === name) ?? null;
const click = (button: HTMLButtonElement | null) => act(() => button?.click());

describe('usePageChip', () => {
  beforeEach(() => {
    onAsk.mockReset();
    useMingoContextStore.setState({ openView: null, recentViews: [] });
    useMingoSheetStore.setState({ lastPage: null, outsidePage: null, newChatPage: null, openerDialogId: null });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('names the page as Mingo is told it, on a list, in the settings and on its own pages', () => {
    for (const [pathname, search, title] of [
      ['/devices/', 'statuses=OFFLINE', 'Devices'],
      ['/settings/', 'tab=api-keys', 'Settings'],
      ['/approvals/', '', 'Needs approval'],
      ['/mingo/archive/', '', 'Chat Archive'],
      ['/mingo/customization/', 'tab=fae', 'Mingo › Customization'],
      ['/mingo/settings/', '', 'Mingo › Settings'],
      ['/dashboard/', '', 'Dashboard'],
    ]) {
      render('page', pathname, search);
      expect(container.textContent).toBe(title);
      expect(named(`Ask Mingo about this page: ${title}`)).not.toBeNull();
    }
  });

  it("draws Mingo's settings pages with their navigation entry's icon", () => {
    for (const [pathname, Icon] of [
      ['/mingo/customization/', ColorPaletteIcon],
      ['/mingo/settings/', SlidersIcon],
    ] as const) {
      render('page', pathname);
      expect(container.querySelector('svg')?.outerHTML).toBe(renderToStaticMarkup(<Icon />));
    }
  });

  it('is drawn as the "Continue …" chip is: an outline compact button', () => {
    render('page');
    const chip = named('Ask Mingo about this page: Devices');
    // The same variant and size as the dock's "Continue …" chip, so the two match.
    expect(chip?.className).toContain('h-6');
  });

  it('asks Mingo for an overview of the page on a click', () => {
    render('page');
    click(named('Ask Mingo about this page: Devices'));
    expect(onAsk).toHaveBeenCalledWith(PAGE_OVERVIEW_PROMPT);
  });

  it("gives the page's own chip no ×: the page is always sent", () => {
    render('page');
    expect(buttons()).toHaveLength(1);
  });

  it("shows nothing on a SaaS tenant's /onboarding, Mingo's home on its way there (CU-17tkuw69uzp)", () => {
    mode.saas = true;
    render('home', '/onboarding/');
    expect(probe.node).toBeNull();
    mode.saas = false;
  });

  it("holds a profile page's chip, loading, until the profiles flag answers, and no other page's", () => {
    mode.saas = true;
    try {
      useFeatureFlagsStore.getState().reset();
      render('page', '/monitoring/', 'tab=profiles');
      expect(named('Ask Mingo about this page: Configuration Profiles')?.disabled).toBe(true);
      expect(container.textContent).not.toContain('Policies');

      render('page', '/devices/');
      expect(named('Ask Mingo about this page: Devices')?.disabled).toBe(false);
      expect(container.textContent).toBe('Devices');

      render('page', '/monitoring/', 'tab=profiles');
      act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]));
      expect(named('Ask Mingo about this page: Configuration Profiles')?.disabled).toBe(false);
      expect(container.textContent).toBe('Configuration Profiles');
    } finally {
      useFeatureFlagsStore.getState().reset();
      mode.saas = false;
    }
  });

  it("holds the audit log's chip, loading, until the access to it is read, and no page's another flag has named", () => {
    mode.saas = true;
    access.read = false;
    try {
      const flags = ['audit-log', 'data-table-grid', 'windows-mdm-profiles'];
      useFeatureFlagsStore.getState().setFlags(flags.map(name => ({ name, enabled: true })));
      render('page', '/logs-page/', 'tab=audit');
      expect(named('Ask Mingo about this page: Audit log')?.disabled).toBe(true);

      render('page', '/monitoring/', 'tab=profiles');
      expect(named('Ask Mingo about this page: Configuration Profiles')?.disabled).toBe(false);

      access.read = true;
      render('page', '/logs-page/', 'tab=audit');
      expect(named('Ask Mingo about this page: Audit log')?.disabled).toBe(false);
    } finally {
      useFeatureFlagsStore.getState().reset();
      access.read = true;
      mode.saas = false;
    }
  });

  it("shows nothing on a desktop's new chat: no page to ask about, wherever the tab was", () => {
    useMingoContextStore.setState({ openView: { type: 'DEVICE', id: 'd-1', label: 'MacBook' } });
    useMingoSheetStore.setState({ lastPage: '/devices/', outsidePage: '/devices/', newChatPage: '/devices/' });
    render('home', '/mingo/');
    expect(probe.node).toBeNull();
  });

  it("names the page's entity, kind first, on its page, and asks about it", () => {
    useMingoContextStore.setState({ openView: { type: 'ORGANIZATION', id: 'o-1', label: 'Default' } });
    for (const route of ['page', 'full-width'] as const) {
      render(route, '/customers/details/', 'id=o-1');
      expect(container.textContent).toBe('Customer: Default');
    }
    click(named('Ask Mingo about this page: Customer: Default'));
    expect(onAsk).toHaveBeenCalledWith(PAGE_OVERVIEW_PROMPT);
  });

  it("names an entity page by its module before its entity lands, as Mingo is told it (never an entity it can't see)", () => {
    render('page', '/customers/details/', 'id=o-1');
    expect(container.textContent).toBe('Customers');
    // An entity of a kind whose module is off is not this page's either.
    useMingoContextStore.setState({ openView: { type: 'INSIGHT', id: 'i-1', label: 'Disk low' } });
    render('page', '/customers/details/', 'id=o-1');
    expect(container.textContent).toBe('Customers');
  });

  it("takes the entity out of Mingo's context with its ×", () => {
    useMingoContextStore.setState({ openView: { type: 'DEVICE', id: 'd-1', label: 'MacBook' } });
    render('page', '/devices/details/', 'id=d-1');
    click(named('Remove Device: MacBook'));
    expect(useMingoContextStore.getState().openView).toBeNull();
    expect(onAsk).not.toHaveBeenCalled();
    expect(container.textContent).toBe('Devices');
  });

  it('names on the chat page the page it was opened from, which its messages are about', () => {
    useMingoSheetStore.setState({ lastPage: '/devices/?statuses=OFFLINE' });
    render('chat', '/mingo/chat/', 'id=d-1');
    expect(container.textContent).toBe('Devices');
    click(named('Ask Mingo about this page: Devices'));
    expect(onAsk).toHaveBeenCalledWith(PAGE_OVERVIEW_PROMPT);
  });

  describe("on a chat page opened from an entity's page", () => {
    const MACBOOK = {
      type: 'DEVICE' as const,
      id: 'm-1',
      label: 'MacBook',
      page: { path: '/devices/details', id: 'm-1' },
    };
    beforeEach(() => {
      useMingoContextStore.setState({ openView: null, recentViews: [MACBOOK] });
      useMingoSheetStore.setState({ lastPage: '/devices/details/?id=m-1', openerDialogId: 'd-1' });
    });

    it("names that page's entity, as its messages carry it, and asks about it", () => {
      render('chat', '/mingo/chat/', 'id=d-1');
      expect(container.textContent).toBe('Device: MacBook');
      click(named('Ask Mingo about this page: Device: MacBook'));
      expect(onAsk).toHaveBeenCalledWith(PAGE_OVERVIEW_PROMPT);
    });

    it('finds it whatever tab the page was left on', () => {
      useMingoSheetStore.setState({ lastPage: '/devices/details/?id=m-1&tab=software' });
      render('chat', '/mingo/chat/', 'id=d-1');
      expect(container.textContent).toBe('Device: MacBook');
    });

    it("takes it out of Mingo's context with its ×, and names the page by its module after", () => {
      render('chat', '/mingo/chat/', 'id=d-1');
      click(named('Remove Device: MacBook'));
      expect(useMingoContextStore.getState().recentViews).toEqual([]);
      expect(container.textContent).toBe('Devices');
    });

    it('names no entity for another chat opened there, nor for an entity no longer in the context', () => {
      render('chat', '/mingo/chat/', 'id=d-2');
      expect(container.textContent).toBe('Devices');
      useMingoContextStore.setState({ recentViews: [] });
      render('chat', '/mingo/chat/', 'id=d-1');
      expect(container.textContent).toBe('Devices');
    });
  });

  it('shows nothing on a chat page opened from no page, or from the home', () => {
    render('chat', '/mingo/chat/', 'id=d-1');
    expect(probe.node).toBeNull();
    useMingoSheetStore.setState({ lastPage: '/mingo/' });
    render('chat', '/mingo/chat/', 'id=d-1');
    expect(probe.node).toBeNull();
  });

  describe('on a phone', () => {
    const matchMedia = window.matchMedia;
    beforeEach(() => {
      // Narrower than md: no query matches.
      window.matchMedia = ((query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })) as unknown as typeof window.matchMedia;
    });
    afterEach(() => {
      window.matchMedia = matchMedia;
    });

    it('names on the home, and on a chat started there, the page a new chat was started over', () => {
      useMingoSheetStore.setState({ lastPage: '/mingo/', outsidePage: '/devices/', newChatPage: '/devices/' });
      render('home', '/mingo/');
      expect(container.textContent).toBe('Devices');
      render('chat', '/mingo/chat/', 'id=d-1');
      expect(container.textContent).toBe('Devices');
    });

    it('shows nothing on the home when the list was opened over no page', () => {
      render('home', '/mingo/');
      expect(probe.node).toBeNull();
    });

    it('shows no chip of the previous page on a home reached another way, nor on a chat started there', () => {
      useMingoSheetStore.setState({ lastPage: '/settings/', outsidePage: '/settings/' });
      render('home', '/mingo/');
      expect(probe.node).toBeNull();
      useMingoSheetStore.setState({ lastPage: '/mingo/' });
      render('chat', '/mingo/chat/', 'id=d-1');
      expect(probe.node).toBeNull();
    });
  });
});
