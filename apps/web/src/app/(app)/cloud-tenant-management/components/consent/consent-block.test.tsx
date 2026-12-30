/**
 * Pins the consent card's inert states and its one platform branch: without a
 * link copy and open are disabled, the probe is not, and the field says so; while a probe runs the
 * controls stay as drawn and only the slot beside the button changes; and "open the link" stays in
 * the window of the mobile shell, which has no tabs, and never uses the desktop shell's own window,
 * which the provider's page would replace. Each assertion was verified to fail with its guard removed.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DirectoryAccessState, DirectoryCapability, DirectoryProvider } from '@/generated/schema-enums';
import type { ShellKind } from '@/lib/platform';
import { ConsentBlock, type ConsentBlockProps } from './consent-block';

const { platform, toast } = vi.hoisted(() => ({ platform: { shell: 'web' as ShellKind }, toast: vi.fn() }));

vi.mock('@/lib/platform', () => ({
  isMobileShell: () => platform.shell === 'mobile',
  isDesktopShell: () => platform.shell === 'desktop',
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast, dismiss: vi.fn() }),
}));

const URL = 'https://login.microsoftonline.com/flamingo.cx/adminconsent?nonce=1';

const BASE: ConsentBlockProps = {
  provider: DirectoryProvider.MICROSOFT_365,
  consentUrl: URL,
  mode: 'new',
  checking: false,
  verdict: null,
  onCheck: vi.fn(),
  onEditDomain: vi.fn(),
};

let container: HTMLDivElement;
let root: Root;

function render(props: Partial<ConsentBlockProps>) {
  act(() => {
    root.render(<ConsentBlock {...BASE} {...props} />);
  });
}

function button(name: string): HTMLButtonElement {
  const match = [...container.querySelectorAll('button')].find(
    element => element.textContent?.trim() === name || element.getAttribute('aria-label') === name,
  );
  if (!match) throw new Error(`no button "${name}"`);
  return match;
}

describe('ConsentBlock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.shell = 'web';
    // jsdom has no `matchMedia` (the same-window hook asks it for the viewport)
    // and no `ResizeObserver` (the `Tag` measures its label for truncation).
    window.matchMedia = () =>
      ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('shows the link with copy, open, check and Edit Domain live', () => {
    render({});
    expect(container.querySelector('input')?.value).toBe(URL);
    expect(button('Copy consent link').disabled).toBe(false);
    expect(button('Open in Microsoft Entra').disabled).toBe(false);
    expect(button('Check Connection').disabled).toBe(false);
    expect(button('Edit Domain').disabled).toBe(false);
  });

  it('without Cloud tenants Manage draws Check Connection and Edit Domain disabled with the reason (RBAC)', () => {
    render({ requires: { met: false, reason: 'Needs Manage on Cloud tenants' } });
    expect(button('Check Connection').disabled).toBe(true);
    expect(button('Edit Domain').disabled).toBe(true);
    // The reason box around each: a disabled button takes no pointer, so its tooltip lives on a focusable wrapper.
    expect(button('Check Connection').parentElement?.getAttribute('tabindex')).toBe('0');
    expect(button('Edit Domain').parentElement?.getAttribute('tabindex')).toBe('0');
    // Reading the link is not a change: copy and open stay live.
    expect(button('Copy consent link').disabled).toBe(false);
    expect(button('Open in Microsoft Entra').disabled).toBe(false);
  });

  it('with Cloud tenants Manage keeps Check Connection and Edit Domain as before', () => {
    render({ requires: { met: true, reason: 'Needs Manage on Cloud tenants' } });
    expect(button('Check Connection').disabled).toBe(false);
    expect(button('Edit Domain').disabled).toBe(false);
    expect(button('Check Connection').parentElement?.getAttribute('tabindex')).toBeNull();
  });

  it('is inert with a placeholder when no link is outstanding', () => {
    render({ consentUrl: null });
    expect(container.querySelector('input')?.placeholder).toBe('No consent link is available yet.');
    expect(button('Copy consent link').disabled).toBe(true);
    expect(button('Open in Microsoft Entra').disabled).toBe(true);
    // The probe needs no link: it is how a revoked tenant is re-verified.
    expect(button('Check Connection').disabled).toBe(false);

    render({ consentUrl: null, mode: 'details' });
    expect(container.querySelector('input')?.placeholder).toContain('use Reconnect');
  });

  it('keeps every control as drawn while the probe runs and shows the dots beside the button', () => {
    render({ checking: true });
    // Frame 2097-122247: nothing greys out; only the slot beside the button changes.
    expect(button('Open in Microsoft Entra').disabled).toBe(false);
    expect(button('Check Connection').disabled).toBe(false);
    expect(button('Check Connection').getAttribute('aria-busy')).toBe('true');
    expect(button('Edit Domain').disabled).toBe(false);
    expect(container.querySelector('[role="status"][aria-label="Checking the connection"]')).not.toBeNull();
    expect(container.textContent).not.toContain('Connected and readable');
  });

  it('names the outcome once the probe answered', () => {
    render({
      verdict: {
        kind: 'answered',
        access: { state: DirectoryAccessState.READ_ONLY, capabilities: [DirectoryCapability.USERS] },
      },
    });
    expect(container.textContent).toContain('Connected and readable');

    render({
      verdict: { kind: 'answered', access: { state: DirectoryAccessState.CONSENT_REVOKED, capabilities: [] } },
    });
    expect(container.textContent).toContain('Consent revoked');
    // Beside the tag, the hint says who has to act.
    expect(container.textContent).toContain('ask them to consent again');

    render({ verdict: { kind: 'failed', message: 'The provider returned an error.' } });
    expect(container.textContent).toContain('The provider returned an error.');
  });

  it('hides the caption row on the details page and the Edit Domain action when none is offered', () => {
    render({ mode: 'details' });
    expect(container.textContent).not.toContain('Grant admin consent');
    render({ mode: 'new', onEditDomain: undefined });
    expect([...container.querySelectorAll('button')].some(b => b.textContent?.trim() === 'Edit Domain')).toBe(false);
  });

  it.each<{ shell: ShellKind; newWindow: boolean }>([
    { shell: 'web', newWindow: true },
    { shell: 'desktop', newWindow: true },
    { shell: 'mobile', newWindow: false },
  ])('opens the link from the $shell app in a new window: $newWindow', ({ shell, newWindow }) => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const assign = vi.fn();
    const location = window.location;
    Object.defineProperty(window, 'location', { value: { ...location, assign }, writable: true, configurable: true });

    platform.shell = shell;
    render({});
    act(() => button('Open in Microsoft Entra').click());
    expect(open.mock.calls).toEqual(newWindow ? [[URL, '_blank', 'noopener,noreferrer']] : []);
    expect(assign.mock.calls).toEqual(newWindow ? [] : [[URL]]);

    Object.defineProperty(window, 'location', { value: location, writable: true, configurable: true });
    open.mockRestore();
  });
});
