/**
 * Pins New Device's Installer File panel against the `/api/installer/*` endpoints (CU-17tkuw6ddrx): Download Installer
 * saves the file under the name the server gave it, Send to Client emails or copies a link and shows it, Revoke All
 * Files asks first and then revokes every file and link of the customer. A tenant whose name looks like a brand gets
 * no file or link (409 INSTALLER_NOT_AVAILABLE), and the panel says so and stops offering them. Without `canSend` there
 * is no Send to Client, and the panel names no link.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  requestBlob: vi.fn(),
  save: vi.fn(),
  // Copy reads the value it is handed, which may still be in flight, as the lib's does.
  copy: vi.fn(async (value: string | Promise<string>) => {
    try {
      await value;
      return true;
    } catch {
      return false;
    }
  }),
  toast: vi.fn<(options: Record<string, unknown>) => void>(),
  mobile: false,
}));

vi.mock('@/lib/api-client', () => ({
  apiClient: { get: state.get, post: state.post, requestBlob: state.requestBlob },
}));
vi.mock('@/lib/native-files', () => ({ saveBlobToDevice: state.save }));
vi.mock('@/lib/platform', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isMobileShell: () => state.mobile,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: state.toast, dismiss: vi.fn() }),
  useCopyToClipboard: () => ({ copy: state.copy, copied: false }),
}));

import { InstallerFilePanel } from './installer-file-panel';

const LINK = 'https://acme.openframe.ai/install/?token=Xq7KpL2mXq7KpL2mXq7KpL2mXq7KpL2m';
const NOT_AVAILABLE = {
  ok: false,
  status: 409,
  data: { code: 'INSTALLER_NOT_AVAILABLE', message: 'brand' },
  error: 'brand',
};

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  state.get.mockResolvedValue({ ok: true, status: 200, data: { count: 2 } });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  state.mobile = false;
  vi.clearAllMocks();
});

/** A few macrotasks: a query's answer reaches its observers through react-query's own scheduled notify. */
async function settle() {
  for (let tick = 0; tick < 3; tick += 1) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  }
}

async function render(organizationId = 'org-1', canSend = true) {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <InstallerFilePanel organizationId={organizationId} customerName="Acme" platform="windows" canSend={canSend} />
      </QueryClientProvider>,
    ),
  );
  await settle();
}

/** Buttons anywhere in the document: the dialogs portal out of the container. */
const button = (label: string) =>
  [...document.querySelectorAll('button')].find(element => element.textContent?.trim() === label);

async function click(label: string) {
  const target = button(label);
  if (!target) throw new Error(`no ${label} button in: ${document.body.textContent}`);
  await act(async () => target.click());
  await settle();
}

async function type(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  await act(async () => {
    setValue?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('focusout', { bubbles: true }));
  });
  await settle();
}

describe('Download Installer', () => {
  it('saves the installer under the name the server gave it, and counts it', async () => {
    const blob = new Blob(['MZ']);
    state.requestBlob.mockResolvedValue({
      ok: true,
      status: 200,
      data: blob,
      headers: new Headers({ 'Content-Disposition': 'attachment; filename="OpenFrame-Setup_acme_Xq7KpL2m.exe"' }),
    });
    await render();
    expect(container.textContent).toContain('2 active installer files');

    await click('Download Installer');
    expect(state.requestBlob).toHaveBeenCalledWith(
      '/api/installer/download?organizationId=org-1&platform=windows',
      expect.objectContaining({ method: 'GET', timeoutMs: 300_000 }),
    );
    expect(state.save).toHaveBeenCalledWith(blob, 'OpenFrame-Setup_acme_Xq7KpL2m.exe');
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Installer downloaded', description: 'OpenFrame-Setup_acme_Xq7KpL2m.exe' }),
    );
    // the count is read again: the download made a new install code
    expect(state.get).toHaveBeenCalledTimes(2);
  });

  it('saves nothing when the answer names no file', async () => {
    state.requestBlob.mockResolvedValue({ ok: true, status: 200, data: new Blob(['MZ']), headers: new Headers() });
    await render();
    await click('Download Installer');
    expect(state.save).not.toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Download failed',
        description: 'The installer came without its file name, so it was not saved. Try again.',
      }),
    );
  });

  it('says the account gets no installer files, and stops offering them, when the backend refuses the brand', async () => {
    state.requestBlob.mockResolvedValue(NOT_AVAILABLE);
    await render();
    await click('Download Installer');
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Installer files are not available for this account. Contact support.',
    );
    expect(button('Download Installer')?.disabled).toBe(true);
    expect(button('Send to Client')?.disabled).toBe(true);
  });

  it('is not offered in the mobile app, which cannot save a file: the client gets a link there', async () => {
    state.mobile = true;
    await render();
    expect(button('Download Installer')).toBeUndefined();
    expect(button('Send to Client')).toBeDefined();
  });

  it('offers nothing until a customer is chosen', async () => {
    await render('');
    expect(button('Download Installer')?.disabled).toBe(true);
    expect(button('Send to Client')?.disabled).toBe(true);
    expect(button('Revoke All Files')?.disabled).toBe(true);
    expect(state.get).not.toHaveBeenCalled();
  });
});

describe('Send to Client', () => {
  it('is offered only with canSend, and the panel names a link only then', async () => {
    await render('org-1', false);
    expect(button('Send to Client')).toBeUndefined();
    expect(button('Download Installer')?.disabled).toBe(false);
    expect(button('Revoke All Files')?.disabled).toBe(false);
    expect(container.textContent).toContain('Anyone with this file can add devices to Acme until');

    await render('org-1', true);
    expect(button('Send to Client')?.disabled).toBe(false);
    expect(container.textContent).toContain('Anyone with this file or link can add devices to Acme until');
  });

  function emailInput() {
    const input = document.querySelector<HTMLInputElement>('input[type="email"]');
    if (!input) throw new Error('no email field');
    return input;
  }

  it('emails a link to the address, says so, and shows the link', async () => {
    state.post.mockResolvedValue({ ok: true, status: 201, data: { link: LINK, emailed: true } });
    await render();
    await click('Send to Client');
    expect(button('Send')?.disabled).toBe(true);

    await type(emailInput(), ' client@example.com ');
    await click('Send');
    expect(state.post).toHaveBeenCalledWith('/api/installer/links', {
      organizationId: 'org-1',
      email: 'client@example.com',
    });
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Link sent', description: 'Sent to client@example.com' }),
    );
    expect(document.body.textContent).toContain(LINK);
  });

  it('refuses an address that is not one', async () => {
    await render();
    await click('Send to Client');
    await type(emailInput(), 'client@');
    expect(document.body.textContent).toContain('Enter a valid email address');
    expect(button('Send')?.disabled).toBe(true);
  });

  it('makes one link per opening for Copy Link, copied within the click, and copies the same one again', async () => {
    state.post.mockResolvedValue({ ok: true, status: 201, data: { link: LINK, emailed: false } });
    await render();
    await click('Send to Client');
    await click('Copy Link');
    // handed over while the link was still being made: a browser takes a write only inside the click
    const [first, words] = state.copy.mock.calls[0] as unknown as [Promise<string>, Record<string, string>];
    expect(first).toBeInstanceOf(Promise);
    await expect(first).resolves.toBe(LINK);
    expect(words).toEqual({ errorTitle: 'Link not copied' });
    expect(document.body.textContent).toContain(LINK);

    await click('Copy Link');
    expect(state.post).toHaveBeenCalledTimes(1);
    expect(state.post).toHaveBeenCalledWith('/api/installer/links', { organizationId: 'org-1' });
    expect(state.copy).toHaveBeenLastCalledWith(LINK);
  });

  it("leaves a failed Copy Link to the copy to report, with the backend's reason, once", async () => {
    state.post.mockResolvedValue({ ok: false, status: 502, data: { code: 'INSTALLER_FILE_UNAVAILABLE' }, error: 'x' });
    await render();
    await click('Send to Client');
    await click('Copy Link');
    const [pending] = state.copy.mock.calls[0] as unknown as [Promise<string>];
    await expect(pending).rejects.toThrow('The installer could not be made right now. Try again in a few minutes.');
    expect(state.toast).not.toHaveBeenCalled();
  });

  it('says why when the email is refused', async () => {
    state.post.mockResolvedValue({
      ok: false,
      status: 429,
      data: { code: 'INSTALLER_LINK_EMAIL_LIMITED' },
      error: 'limited',
    });
    await render();
    await click('Send to Client');
    await type(emailInput(), 'client@example.com');
    await click('Send');
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Email not sent',
        description: 'Too many emails were sent. Try again later, or copy the link instead.',
      }),
    );
  });

  it('stops offering links in the dialog, Enter included, and the panel when the backend refuses the brand', async () => {
    state.post.mockResolvedValue(NOT_AVAILABLE);
    await render();
    await click('Send to Client');
    await click('Copy Link');
    await expect(state.copy.mock.calls[0]?.[0]).rejects.toThrow(
      'Installer files are not available for this account. Contact support.',
    );
    expect(button('Copy Link')?.disabled).toBe(true);

    await type(emailInput(), 'client@example.com');
    expect(button('Send')?.disabled).toBe(true);
    await act(async () => {
      emailInput().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await settle();
    expect(state.post).toHaveBeenCalledTimes(1);

    await click('Close');
    expect(button('Send to Client')?.disabled).toBe(true);
  });
});

describe('Revoke All Files', () => {
  it('asks first, then revokes every file and link of the customer and reads the count again', async () => {
    state.post.mockResolvedValue({ ok: true, status: 200, data: { revoked: 2 } });
    await render();
    await click('Revoke All Files');
    expect(document.body.textContent).toContain(
      'Revoke all installer files for Acme? Files and links already sent stop working. Devices already added stay.',
    );
    expect(state.post).not.toHaveBeenCalled();

    state.get.mockResolvedValue({ ok: true, status: 200, data: { count: 0 } });
    const confirm = [...document.querySelectorAll('[role="dialog"] button')].find(
      element => element.textContent?.trim() === 'Revoke All Files',
    ) as HTMLButtonElement | undefined;
    if (!confirm) throw new Error('no confirm button');
    await act(async () => confirm.click());
    await settle();

    expect(state.post).toHaveBeenCalledWith('/api/installer/revoke-all', { organizationId: 'org-1' });
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Installer files revoked',
        description: '2 files and links for Acme stopped working.',
      }),
    );
    expect(container.textContent).toContain('No active installer files');
    expect(button('Revoke All Files')?.disabled).toBe(true);
  });

  it('is off when no file or link of the customer works', async () => {
    state.get.mockResolvedValue({ ok: true, status: 200, data: { count: 0 } });
    await render();
    expect(container.textContent).toContain('No active installer files');
    expect(button('Revoke All Files')?.disabled).toBe(true);
  });
});
