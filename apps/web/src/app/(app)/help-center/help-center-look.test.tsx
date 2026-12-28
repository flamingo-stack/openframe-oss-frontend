/**
 * The two switches that give the lib's Help Center the app's look (CU-17tkuw6d4x5). What each one does is the lib's own
 * test; here, that the app sets them.
 */
import { useHelpCenterTitleSize } from '@flamingo-stack/openframe-frontend-core/contexts';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppGroupLayout from '../layout';
import TicketsPage from './tickets/page';

const passThrough = vi.hoisted(
  () =>
    ({ children }: { children?: ReactNode }) =>
      children,
);

vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<object>()),
  usePathname: () => '/help-center/tickets',
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/tickets', () => ({
  HelpCenterList: ({ formLayout = 'default' }: { formLayout?: string }) => <p>form: {formLayout}</p>,
}));
vi.mock('@/app/components/app-layout', () => ({ AppLayout: passThrough }));
vi.mock('@/app/components/openframe-chat-runtime-provider', () => ({ OpenframeChatRuntimeProvider: passThrough }));
vi.mock('@/app/components/device-status-display-from-flag', () => ({ DeviceStatusDisplayFromFlag: passThrough }));
vi.mock('@/app/components/device-status-support-gate', () => ({ DeviceStatusSupportGate: passThrough }));
vi.mock('@/app/components/mingo-dialog-param-bridge', () => ({ MingoDialogParamBridge: () => null }));
vi.mock('@/app/components/shell-navigator-registrar', () => ({ ShellNavigatorRegistrar: () => null }));

/** What a Help Center page of the lib reads for its title. */
function TitleSize() {
  return <p>title: {useHelpCenterTitleSize()}</p>;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe("the Help Center in the app's look", () => {
  it("draws its page titles at the app's title size, not the 56px hero", () => {
    act(() =>
      root.render(
        <AppGroupLayout>
          <TitleSize />
        </AppGroupLayout>,
      ),
    );
    expect(container.textContent).toBe('title: h2');
  });

  it('draws the new-ticket form as a card of the app, not the contact form', () => {
    act(() => root.render(<TicketsPage />));
    expect(container.textContent).toBe('form: card');
  });
});
