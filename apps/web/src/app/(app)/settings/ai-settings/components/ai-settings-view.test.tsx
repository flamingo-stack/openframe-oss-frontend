/**
 * The AI settings drawn on Mingo's own pages (CU-17tkuw6h6em): Customization offers the Mingo and Fae tabs, unchanged
 * inside; Settings shows Fae's guardrails with no tab rail. The Settings card's page keeps every tab. The views are
 * stubs that show which one is drawn and whether it is in edit mode; the reads are mocked.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The lib tab rail measures itself for its scroll shadows; jsdom has no `ResizeObserver`, and nothing here needs it.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const url = vi.hoisted(() => ({ search: '' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(url.search),
}));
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

import { type AiSettingsPage, AiSettings } from './ai-settings-view';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(page: AiSettingsPage, search = '') {
  url.search = search;
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <AiSettings page={page} />
      </QueryClientProvider>,
    ),
  );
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
    render('mingo-customization');
    expect(heading()).toBe('Customization');
    expect(subtitle()).toBe('How Mingo answers your technicians and how Fae looks and answers your customers’ people.');
    expect(tabLabels()).toEqual(['Mingo', 'Fae']);
    expect(shown()).toBe('mingo');
  });

  it("opens Fae's tab, the customer view, from `?tab=fae`", () => {
    render('mingo-customization', 'tab=fae');
    expect(shown()).toBe('customer');
  });

  it("opens Mingo's tab for a tab it does not have", () => {
    render('mingo-customization', 'tab=guardrails');
    expect(shown()).toBe('mingo');
  });

  it('switches to Fae on a click', () => {
    render('mingo-customization');
    act(() => button('Fae')?.click());
    expect(shown()).toBe('customer');
  });

  it('opens the form in edit mode from Edit Settings, and from `?edit=true`', () => {
    render('mingo-customization', 'tab=fae');
    act(() => button('Edit Settings')?.click());
    expect(shown()).toBe('customer editing');
    act(() => root.unmount());
    root = createRoot(container);
    render('mingo-customization', 'tab=mingo&edit=true');
    expect(shown()).toBe('mingo editing');
  });
});

describe('Mingo › Settings', () => {
  it("is headed Settings, with its line, and shows Fae's guardrails with no tab rail", () => {
    render('mingo-settings', 'tab=mingo');
    expect(heading()).toBe('Settings');
    expect(subtitle()).toBe('What Fae may do for your customers’ people, by default.');
    expect(tabLabels()).toEqual([]);
    expect(shown()).toBe('guardrails');
  });

  it('opens the form in edit mode from Edit Settings, and from `?edit=true`', () => {
    render('mingo-settings');
    act(() => button('Edit Settings')?.click());
    expect(shown()).toBe('guardrails editing');
    act(() => root.unmount());
    root = createRoot(container);
    render('mingo-settings', 'edit=true');
    expect(shown()).toBe('guardrails editing');
  });
});

describe("the Settings card's page", () => {
  it('keeps its heading, its Back and every tab', () => {
    render('settings', 'tab=device-guardrails');
    expect(heading()).toBe('Guardrails & AI Settings');
    expect(subtitle()).toBeUndefined();
    expect(button('Back')).toBeDefined();
    expect(shown()).toBe('device-guardrails');
  });
});
