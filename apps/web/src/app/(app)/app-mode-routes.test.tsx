/**
 * The routes that exist in one app mode resolve themselves in the other: a SaaS
 * tenant's dashboard is the Mingo-first shell's (the tour forwards to Mingo's home, a new
 * chat), and an OSS tenant has no Mingo (its pages forward to the dashboard, approvals to
 * notifications).
 * App mode is synchronous, so nothing waits and nothing draws a loader.
 */

import type { ComponentType } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageFallbackProvider } from '@/app/components/page-fallback-context';
import { toGlobalId } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import ApprovalsPage from './approvals/page';
import Dashboard from './dashboard/page';
import MingoArchivePage from './mingo/archive/page';
import MingoChatPage from './mingo/chat/page';
import MingoCustomizationPage from './mingo/customization/page';
import MingoHomePage from './mingo/page';
import MingoSettingsPage from './mingo/settings/page';
import OnboardingPage from './onboarding/page';
import AiSettingsPage from './settings/ai-settings/page';

const { replace, mode } = vi.hoisted(() => ({
  replace: vi.fn<(href: string) => void>(),
  mode: { saas: true },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => mode.saas,
}));
// Who may open them is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('@/app/(app)/dashboard/components/dashboard-content', () => ({ default: () => <p>dashboard</p> }));
vi.mock('@/app/(app)/onboarding/components/onboarding-content', () => ({ OnboardingContent: () => <p>tour</p> }));
vi.mock('@/app/(app)/mingo/home/mingo-new-chat', () => ({ MingoNewChat: () => <p>new chat</p> }));
vi.mock('@/app/(app)/mingo/home/mingo-dashboard', () => ({ MingoDashboard: () => <p>mingo dashboard</p> }));
// Manhattan v2's Start Work reads "Needs you" (Relay, the dashboard's queries): not what this file tests.
vi.mock('@/app/(app)/mingo/home/manhattan-start-work', () => ({ ManhattanStartWork: () => <p>start work</p> }));
vi.mock('@/app/(app)/mingo/chat/mingo-chat-view', () => ({
  MingoChatView: ({ dialogId }: { dialogId: string | null }) => <p>chat {dialogId ?? 'new'}</p>,
}));
vi.mock('@/app/(app)/mingo/archive/mingo-archive-view', () => ({
  MingoArchiveView: () => <p>archive</p>,
}));
vi.mock('@/app/(app)/approvals/approvals-view', () => ({ ApprovalsView: () => <p>approvals</p> }));
vi.mock('@/app/(app)/mingo/customization/mingo-customization-view', () => ({
  MingoCustomizationView: () => <p>customization</p>,
}));
vi.mock('@/app/(app)/mingo/settings/mingo-settings-view', () => ({ MingoSettingsView: () => <p>mingo settings</p> }));
vi.mock('@/app/(app)/settings/ai-settings/components/ai-settings-view', () => ({
  AiSettings: () => <p>ai settings</p>,
}));

const RAW = '6ac4e3a3fb523d620947f238';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  replace.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.history.replaceState(null, '', '/');
});

function renderAt(url: string, Page: ComponentType, saas: boolean) {
  mode.saas = saas;
  window.history.replaceState(null, '', url);
  act(() => root.render(<Page />));
}

describe('a SaaS tenant', () => {
  it('renders the Mingo pages', () => {
    renderAt('/mingo', MingoHomePage, true);
    expect(container.textContent).toBe('new chat');
    renderAt(`/mingo/chat?id=${RAW}`, MingoChatPage, true);
    expect(container.textContent).toBe(`chat ${RAW}`);
    renderAt('/mingo/archive', MingoArchivePage, true);
    expect(container.textContent).toBe('archive');
    renderAt('/approvals', ApprovalsPage, true);
    expect(container.textContent).toBe('approvals');
    expect(replace).not.toHaveBeenCalled();
  });

  it("renders the Mingo-first shell's dashboard (the sidebar's; a login lands on Mingo's home)", () => {
    renderAt('/dashboard', Dashboard, true);
    expect(container.textContent).toBe('mingo dashboard');
    expect(replace).not.toHaveBeenCalled();
  });

  it('forwards the tour to Mingo home, with its query and fragment', () => {
    renderAt('/onboarding', OnboardingPage, true);
    expect(container.textContent).toBe('');
    expect(replace).toHaveBeenCalledWith('/mingo');
    renderAt('/onboarding/?utm_source=mail#step-tickets', OnboardingPage, true);
    expect(replace).toHaveBeenLastCalledWith('/mingo?utm_source=mail#step-tickets');
  });

  it("draws the page slot's stand-in on the way, never an empty page (CU-17tkuw69uzq, CU-17tkuw69uzp)", () => {
    mode.saas = true;
    window.history.replaceState(null, '', '/onboarding/');
    act(() =>
      root.render(
        <PageFallbackProvider value={<p>start work skeleton</p>}>
          <OnboardingPage />
        </PageFallbackProvider>,
      ),
    );
    expect(container.textContent).toBe('start work skeleton');
  });

  it('swaps a Relay global chat id in the URL for the raw one', () => {
    renderAt(`/mingo/chat?id=${toGlobalId('Dialog', RAW)}`, MingoChatPage, true);
    expect(container.textContent).toBe('');
    expect(replace).toHaveBeenCalledWith(`/mingo/chat?id=${RAW}`);
  });

  it('sends a chat link without an id to Mingo home', () => {
    renderAt('/mingo/chat', MingoChatPage, true);
    expect(replace).toHaveBeenCalledWith('/mingo');
  });

  it('draws "What to ask Mingo?" as a new chat on the chat page', () => {
    renderAt(routes.mingo.whatToAsk, MingoChatPage, true);
    expect(container.textContent).toBe('chat new');
    expect(replace).not.toHaveBeenCalled();
  });

  it("renders Mingo's Customization and Settings pages", () => {
    renderAt(routes.mingo.customization({ tab: 'fae' }), MingoCustomizationPage, true);
    expect(container.textContent).toBe('customization');
    renderAt(routes.mingo.settings(), MingoSettingsPage, true);
    expect(container.textContent).toBe('mingo settings');
    expect(replace).not.toHaveBeenCalled();
  });

  // The only redirect (`proxy.ts` takes none, OFFE-017): a load, an in-app link and the static export (CU-17tkuw6h6eq).
  it("forwards the Settings card's AI settings to each tab's own page, edit mode kept", () => {
    renderAt('/settings/ai-settings/', AiSettingsPage, true);
    expect(replace).toHaveBeenLastCalledWith('/mingo/customization');
    renderAt('/settings/ai-settings/?tab=customer&edit=true', AiSettingsPage, true);
    expect(replace).toHaveBeenLastCalledWith('/mingo/customization?tab=fae&edit=true');
    renderAt('/settings/ai-settings/?tab=guardrails&edit=true', AiSettingsPage, true);
    expect(replace).toHaveBeenLastCalledWith('/mingo/settings?edit=true');
    renderAt('/settings/ai-settings/?tab=device-guardrails', AiSettingsPage, true);
    expect(replace).toHaveBeenLastCalledWith('/settings/device-guardrails');
  });

  it("draws the page slot's stand-in on the way, never the old page", () => {
    mode.saas = true;
    window.history.replaceState(null, '', '/settings/ai-settings/?tab=guardrails');
    act(() =>
      root.render(
        <PageFallbackProvider value={<p>shell loader</p>}>
          <AiSettingsPage />
        </PageFallbackProvider>,
      ),
    );
    expect(container.textContent).toBe('shell loader');
    expect(replace).toHaveBeenCalledExactlyOnceWith('/mingo/settings');
  });
});

describe('an OSS tenant', () => {
  it('renders the dashboard and the tour', () => {
    renderAt('/dashboard', Dashboard, false);
    expect(container.textContent).toBe('dashboard');
    renderAt('/onboarding', OnboardingPage, false);
    expect(container.textContent).toBe('tour');
    expect(replace).not.toHaveBeenCalled();
  });

  it("renders the Settings card's AI settings, every tab and edit mode, as before", () => {
    renderAt('/settings/ai-settings/', AiSettingsPage, false);
    expect(container.textContent).toBe('ai settings');
    renderAt('/settings/ai-settings/?tab=guardrails&edit=true', AiSettingsPage, false);
    expect(container.textContent).toBe('ai settings');
    expect(replace).not.toHaveBeenCalled();
  });

  it('sends the Mingo pages to the dashboard and approvals to notifications', () => {
    renderAt('/mingo', MingoHomePage, false);
    expect(replace).toHaveBeenLastCalledWith('/dashboard');
    renderAt(`/mingo/chat?id=${RAW}`, MingoChatPage, false);
    expect(replace).toHaveBeenLastCalledWith('/dashboard');
    renderAt('/mingo/archive', MingoArchivePage, false);
    expect(replace).toHaveBeenLastCalledWith('/dashboard');
    renderAt('/mingo/customization', MingoCustomizationPage, false);
    expect(replace).toHaveBeenLastCalledWith('/dashboard');
    renderAt('/mingo/settings', MingoSettingsPage, false);
    expect(replace).toHaveBeenLastCalledWith('/dashboard');
    renderAt('/approvals', ApprovalsPage, false);
    expect(replace).toHaveBeenLastCalledWith('/notifications');
    expect(container.textContent).toBe('');
  });
});
