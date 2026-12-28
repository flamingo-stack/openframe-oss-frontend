/**
 * The AI settings on the pages that draw them (CU-17tkuw6h6em): Mingo › Customization offers the Mingo and Fae tabs,
 * unchanged inside; the Settings card's page keeps every tab. On both, a tab switch writes `?tab=` and the tab follows
 * the address. The views are stubs that show which one is drawn and whether it is in edit mode; the reads are mocked.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '@/lib/routes';

// The lib tab rail measures itself for its scroll shadows; jsdom has no `ResizeObserver`, and nothing here needs it.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

/** The address: its query, who reads it, and the one `router.replace` whose navigation has not landed yet. */
const url = vi.hoisted(() => ({ search: '', written: null as string | null, readers: new Set<() => void>() }));

// RBAC (CU-17tkuw6b73x): roles off, as before; who may see what is not under test here.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  const router = {
    push: () => {},
    replace: (href: string) => {
      url.written = href;
    },
    back: () => {},
  };
  const subscribe = (reader: () => void) => {
    url.readers.add(reader);
    return () => url.readers.delete(reader);
  };
  return {
    useRouter: () => router,
    usePathname: () => '/',
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => url.search)),
  };
});
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval-gate', () => ({
  useRemoteAccessApprovalGate: () => 'on',
}));

const read = { config: null, isLoading: false, error: null, isOffline: false, refetch: () => {} };
vi.mock('../hooks/use-agent-ai-config', () => ({
  useAdminAiConfig: () => read,
  useClientAiConfig: () => read,
  useUpdateClientAiConfig: () => ({ update: async () => {} }),
}));
vi.mock('../hooks/use-client-view', () => ({
  clientViewQueryKeys: { all: ['client-view'] },
  useClientView: () => ({ ...read, view: null }),
  useUpdateClientView: () => ({ update: async () => null }),
  withClientViewCreateFields: (input: unknown) => input,
}));
vi.mock('../hooks/use-save-mingo-ai-settings', () => ({
  useSaveMingoAiSettings: () => ({ save: () => {}, isPending: false }),
}));
vi.mock('../hooks/use-update-ai-configuration', () => ({
  useUpdateAiConfiguration: () => ({ updateAiConfiguration: () => {} }),
}));

/** A tab's view: its name, and `editing` in edit mode. */
function stubView(name: string) {
  function StubView({ isEditMode }: { isEditMode: boolean }) {
    return (
      <p data-testid="view">
        {name}
        {isEditMode ? ' editing' : ''}
      </p>
    );
  }
  return StubView;
}
vi.mock('./mingo-ai-chat-tab', () => ({ MingoAiChatTab: stubView('mingo') }));
vi.mock('./customer-ai-assistant-tab', () => ({
  CUSTOMER_AI_ASSISTANT_FORM_ID: 'customer-form',
  CustomerAiAssistantTab: stubView('customer'),
}));
vi.mock('./guardrails/guardrails-tab', () => ({
  GUARDRAILS_FORM_ID: 'guardrails-form',
  GuardrailsTab: stubView('guardrails'),
}));
vi.mock('./device-guardrails/device-guardrails-tab', () => ({
  DEVICE_GUARDRAILS_FORM_ID: 'device-guardrails-form',
  DeviceGuardrailsTab: stubView('device-guardrails'),
}));

import { MingoCustomizationView } from '@/app/(app)/mingo/customization/mingo-customization-view';
import { AiSettings } from './ai-settings-view';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  url.written = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const PAGES = { customization: MingoCustomizationView, settingsCard: AiSettings };

function render(page: keyof typeof PAGES, search = '') {
  const Page = PAGES[page];
  url.search = search;
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <Page />
      </QueryClientProvider>,
    ),
  );
}

/** The address changes under the open page: Back, Forward, a link to the page. */
function goTo(search: string) {
  act(() => {
    url.search = search;
    for (const reader of url.readers) reader();
  });
}

/** The page's own `router.replace` lands: the address is the one it wrote. */
function land() {
  goTo(new URL(url.written ?? '', 'http://local').search.slice(1));
}

const shown = () => container.querySelector('[data-testid="view"]')?.textContent;
const heading = () => container.querySelector('h1')?.textContent;
const subtitle = () => container.querySelector('header p')?.textContent;
const buttons = () => [...container.querySelectorAll('button')];
const button = (label: string) => buttons().find(b => b.textContent?.trim() === label);
/** The tab rail's labels: every button but Edit Settings (the page has no Back here). */
const tabLabels = () =>
  buttons()
    .map(b => b.textContent?.trim())
    .filter(label => label && label !== 'Edit Settings');

describe('Mingo › Customization', () => {
  it('is headed Customization, with its line, and offers the Mingo and Fae tabs, Mingo first', () => {
    render('customization');
    expect(heading()).toBe('Customization');
    expect(subtitle()).toBe('How Mingo answers your technicians and how Fae looks and answers your customers’ people.');
    expect(tabLabels()).toEqual(['Mingo', 'Fae']);
    expect(shown()).toBe('mingo');
  });

  it("opens Fae's tab, the customer view, from `?tab=fae`", () => {
    render('customization', 'tab=fae');
    expect(shown()).toBe('customer');
  });

  it("opens Mingo's tab for a tab it does not have", () => {
    render('customization', 'tab=guardrails');
    expect(shown()).toBe('mingo');
  });

  it("switches to Fae on a click and writes its tab to the address, without the last tab's `edit`", () => {
    render('customization', 'tab=mingo&edit=true');
    act(() => button('Fae')?.click());
    expect(shown()).toBe('customer');
    expect(url.written).toBe(routes.mingo.customization({ tab: 'fae' }));
    land();
    expect(shown()).toBe('customer');
    act(() => button('Mingo')?.click());
    expect(url.written).toBe(routes.mingo.customization({ tab: 'mingo' }));
    land();
    expect(shown()).toBe('mingo');
  });

  it('follows the address on Back and Forward, and leaves the edit form of the tab it left', () => {
    render('customization');
    act(() => button('Edit Settings')?.click());
    goTo('tab=fae');
    expect(shown()).toBe('customer');
    goTo('');
    expect(shown()).toBe('mingo');
    goTo('tab=fae&edit=true');
    expect(shown()).toBe('customer editing');
    expect(url.written).toBeNull();
  });

  it('keeps the edit form opened between a click on a tab and its address landing', () => {
    render('customization');
    act(() => button('Fae')?.click());
    act(() => button('Edit Settings')?.click());
    land();
    expect(shown()).toBe('customer editing');
  });

  it('opens the form in edit mode from Edit Settings, and from `?edit=true`', () => {
    render('customization', 'tab=fae');
    act(() => button('Edit Settings')?.click());
    expect(shown()).toBe('customer editing');
    act(() => root.unmount());
    root = createRoot(container);
    render('customization', 'tab=mingo&edit=true');
    expect(shown()).toBe('mingo editing');
  });
});

describe("the Settings card's page", () => {
  it('keeps its heading, its Back and every tab', () => {
    render('settingsCard', 'tab=device-guardrails');
    expect(heading()).toBe('Guardrails & AI Settings');
    expect(subtitle()).toBeUndefined();
    expect(button('Back')).toBeDefined();
    expect(shown()).toBe('device-guardrails');
  });

  it('writes a tab switch to its own address, and follows the address', () => {
    render('settingsCard');
    act(() => button('Default Customer AI Configuration')?.click());
    expect(shown()).toBe('customer');
    expect(url.written).toBe(routes.settings.aiSettings({ tab: 'customer' }));
    land();
    goTo('tab=guardrails');
    expect(shown()).toBe('guardrails');
    goTo('');
    expect(shown()).toBe('mingo');
  });
});
