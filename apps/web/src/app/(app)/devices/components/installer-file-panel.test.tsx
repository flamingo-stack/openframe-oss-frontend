/**
 * Pins New Device's Installer File panel against the `/api/installer/*` endpoints (CU-17tkuw6ddrx): Download Installer
 * saves the file under the name the server gave it, Send to Client shows a link and copies it or emails it from one of
 * the MSP's own mailboxes (`sendInstallerLink`, CU-17tkuw6h9rz), Revoke All Files asks first and then revokes every
 * file and link of the customer. A tenant whose name looks like a brand gets no file or link (409
 * INSTALLER_NOT_AVAILABLE), and the panel says so and stops offering them. Without `canSend` there is no Send to
 * Client, and the panel names no link.
 */

import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  requestBlob: vi.fn(),
  mailboxes: vi.fn(),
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
vi.mock('@/app/(app)/incidents/customer-email/customer-email-api', () => ({
  fetchCustomerEmailOptions: state.mailboxes,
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
const SUPPORT = { id: 'mailbox-1', address: 'support@msp.com', canSend: true, suggested: true, otherCustomer: null };
const HELPDESK = { ...SUPPORT, id: 'mailbox-2', address: 'helpdesk@msp.com', suggested: false };
const SIGNED_OUT = { ...HELPDESK, id: 'mailbox-3', address: 'old@msp.com', canSend: false };
/** The customer has no contacts, so the read says no email can go: any address is allowed here. */
const optionsWith = (...mailboxes: object[]) => ({
  available: false,
  unavailableReason: 'NO_RECIPIENT',
  mailboxes,
  recipients: [],
});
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
  state.mailboxes.mockResolvedValue(optionsWith(SUPPORT));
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

async function pressEnter(target: HTMLElement | null | undefined) {
  if (!target) throw new Error('nothing to press Enter on');
  await act(async () => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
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

  /** The links the backend makes, one per call, and how each email ends. */
  function serve({ links = [LINK], emails }: { links?: string[]; emails: unknown[] }) {
    const nextLink = [...links];
    const nextEmail = [...emails];
    state.post.mockImplementation(async (url: string) =>
      url === '/chat/graphql' ? nextEmail.shift() : { ok: true, status: 201, data: { link: nextLink.shift() } },
    );
  }
  const emailAnswer = (payload: object) => ({
    ok: true,
    status: 200,
    data: { data: { sendInstallerLink: { delivery: null, userErrors: [], ...payload } } },
  });
  const delivery = (deliveryState: string, failureReason: string | null = null) =>
    emailAnswer({ delivery: { state: deliveryState, failureReason } });
  const refusal = (code: string, message: string, field: string[] | null = null) =>
    emailAnswer({ userErrors: [{ code, message, field }] });

  const linksMade = () =>
    state.post.mock.calls.filter(([url]) => url === '/api/installer/links').map(([, body]) => body);
  const emailsSent = () =>
    state.post.mock.calls.filter(([url]) => url === '/chat/graphql').map(([, body]) => body.variables.input);

  async function openDialog() {
    await render();
    await click('Send to Client');
  }
  async function openAndSend(to = 'client@example.com') {
    await openDialog();
    await type(emailInput(), to);
    await click('Send');
  }

  it('makes a link, shows it, and emails it from the mailbox to any address', async () => {
    serve({ emails: [delivery('SENT')] });
    state.mailboxes.mockResolvedValue(optionsWith(SUPPORT, SIGNED_OUT));
    await openDialog();
    expect(state.mailboxes).toHaveBeenCalledExactlyOnceWith('org-1');
    expect(document.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe('support@msp.com');
    expect(button('Send')?.disabled).toBe(true);

    await type(emailInput(), ' client@example.com ');
    await click('Send');
    expect(linksMade()).toEqual([{ organizationId: 'org-1' }]);
    expect(emailsSent()).toEqual([{ link: LINK, to: 'client@example.com', mailboxId: 'mailbox-1' }]);
    expect(state.toast).toHaveBeenCalledExactlyOnceWith({
      title: 'Link sent',
      description: 'Sent to client@example.com',
      variant: 'success',
    });
    expect(document.body.textContent).toContain(LINK);
  });

  it('shows the link before the email answers, and sends one email for two clicks', async () => {
    let answerEmail: (value: unknown) => void = () => {};
    serve({ emails: [new Promise(resolve => (answerEmail = resolve)), delivery('SENT')] });
    await openDialog();
    await type(emailInput(), 'client@example.com');
    const sendButton = button('Send');
    await act(async () => sendButton?.click());
    await act(async () => sendButton?.click());
    await settle();
    expect(document.body.textContent).toContain(LINK);
    expect(state.toast).not.toHaveBeenCalled();
    for (const label of ['Close', 'Copy Link', 'Send']) expect(button(label)?.disabled).toBe(true);
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(document.body.textContent).toContain(LINK);

    await act(async () => answerEmail(delivery('SENT')));
    await settle();
    expect(emailsSent()).toHaveLength(1);
    expect(button('Send')?.disabled).toBe(false);
  });

  it('sends one email on Enter, and none on Enter while it is on its way', async () => {
    serve({ emails: [new Promise(() => {}), delivery('SENT')] });
    await openDialog();
    await type(emailInput(), 'client@example.com');
    await pressEnter(emailInput());
    expect(emailsSent()).toHaveLength(1);
    await pressEnter(emailInput());
    expect(emailsSent()).toHaveLength(1);
  });

  it('names every field for a screen reader', async () => {
    await openDialog();
    const names = [...document.querySelectorAll('[role="dialog"] input')].map(input =>
      input.getAttribute('aria-label'),
    );
    expect(names).toEqual(['From', 'Client Email']);
  });

  it('offers From when several mailboxes can send, and emails from the one picked', async () => {
    // Radix scrolls to the chosen item on open; jsdom has no layout to scroll.
    Element.prototype.scrollIntoView = () => {};
    serve({ emails: [delivery('SENT'), delivery('SENT')] });
    state.mailboxes.mockResolvedValue(optionsWith(SUPPORT, HELPDESK, SIGNED_OUT));
    await openAndSend();
    expect(emailsSent()[0]).toMatchObject({ mailboxId: 'mailbox-1' });

    const from = document.querySelector<HTMLElement>('[role="combobox"][aria-label="From"]');
    expect(from?.textContent).toContain('support@msp.com');
    await pressEnter(from);
    const choices = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(choices.map(choice => [choice.textContent, choice.hasAttribute('data-disabled')])).toEqual([
      ['support@msp.com', false],
      ['helpdesk@msp.com', false],
      ['old@msp.com', true],
    ]);
    await pressEnter(choices[1]);
    await click('Send');
    expect(emailsSent()[1]).toMatchObject({ mailboxId: 'mailbox-2' });
  });

  /** The line under From; null when the dialog keeps no place for it. */
  const mailboxNotice = () => document.querySelector('[role="dialog"] p[role="status"]')?.textContent ?? null;

  it('says the mailbox is set up for another customer, and still emails from it', async () => {
    serve({ emails: [delivery('SENT')] });
    state.mailboxes.mockResolvedValue(optionsWith({ ...SUPPORT, otherCustomer: 'Globex' }));
    await openAndSend();
    expect(mailboxNotice()).toBe('This mailbox is set up for another customer, Globex.');
    expect(emailsSent()).toHaveLength(1);
  });

  it('says so of the mailbox picked, and keeps the place of that line for the others', async () => {
    Element.prototype.scrollIntoView = () => {};
    state.mailboxes.mockResolvedValue(optionsWith(SUPPORT, { ...HELPDESK, otherCustomer: 'Globex' }));
    await openDialog();
    expect(mailboxNotice()).toBe('');

    await pressEnter(document.querySelector<HTMLElement>('[role="combobox"][aria-label="From"]'));
    await pressEnter(document.querySelectorAll<HTMLElement>('[role="option"]')[1]);
    expect(mailboxNotice()).toBe('This mailbox is set up for another customer, Globex.');
  });

  it('keeps no place for that line when no mailbox that can send is set up for another customer', async () => {
    state.mailboxes.mockResolvedValue(optionsWith(SUPPORT, { ...SIGNED_OUT, otherCustomer: 'Globex' }));
    await openDialog();
    expect(mailboxNotice()).toBeNull();
  });

  it.each([
    [
      'none is connected',
      [],
      'No support mailbox is connected. Connect one in Settings → Email to ticket.',
      '/settings/email-to-ticket',
    ],
    ['none can send', [SIGNED_OUT], 'Email is off: nobody has signed in to send from a support mailbox.', undefined],
  ])('says why no email can go when %s, and still copies a link', async (_case, mailboxes, reason, settingsHref) => {
    serve({ emails: [] });
    state.mailboxes.mockResolvedValue(optionsWith(...mailboxes));
    await openDialog();
    const notice = document.querySelector('[role="dialog"] p[role="status"]');
    expect(notice?.textContent).toBe(reason);
    expect(notice?.querySelector('a')?.getAttribute('href')).toBe(settingsHref);
    expect(emailInput().disabled).toBe(true);
    expect(button('Send')?.disabled).toBe(true);

    await click('Copy Link');
    expect(document.body.textContent).toContain(LINK);
  });

  it('turns the email off when the mailboxes cannot be read, and reads them again on Retry', async () => {
    state.mailboxes.mockRejectedValueOnce(new Error('boom'));
    await openDialog();
    expect(document.body.textContent).toContain("Couldn't read the mailboxes an email can be sent from.");
    expect(emailInput().disabled).toBe(true);
    expect(button('Copy Link')?.disabled).toBe(false);

    await click('Retry');
    expect(document.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe('support@msp.com');
    expect(emailInput().disabled).toBe(false);
  });

  it('keeps the link after a failed email, and sends the same one again, as Copy Link does', async () => {
    serve({ emails: [delivery('FAILED', 'Gmail refused the email (400).'), delivery('SENT')] });
    await openAndSend();
    expect(state.toast).toHaveBeenLastCalledWith({
      title: 'Email not sent',
      description: 'Gmail refused the email (400).',
      variant: 'destructive',
    });
    expect(document.body.textContent).toContain(LINK);

    await click('Copy Link');
    expect(state.copy).toHaveBeenLastCalledWith(LINK);
    await click('Send');
    expect(linksMade()).toHaveLength(1);
    expect(emailsSent().map(email => email.link)).toEqual([LINK, LINK]);
  });

  it('does not say "not sent" of an email nobody confirmed', async () => {
    serve({ emails: [delivery('UNCONFIRMED', 'Gmail did not answer in time.'), { ok: false, status: 0, error: 'x' }] });
    await openAndSend();
    expect(state.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'The email may have been sent',
        description: 'Gmail did not answer in time.',
      }),
    );
    await click('Send');
    expect(state.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: 'The email may have been sent',
        description: 'The server did not confirm it. Check with the client before sending it again.',
      }),
    );
  });

  it('makes a new link only after the backend no longer knows this one', async () => {
    const newLink = LINK.replace('Xq7K', 'Zz9P');
    serve({
      links: [LINK, newLink],
      emails: [refusal('INSTALLER_LINK_NOT_FOUND', 'This installer link is no longer valid.'), delivery('SENT')],
    });
    await openAndSend();
    expect(state.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Email not sent', description: 'This installer link is no longer valid.' }),
    );
    expect(document.body.textContent).not.toContain(LINK);

    await click('Send');
    expect(emailsSent().map(email => email.link)).toEqual([LINK, newLink]);
    expect(document.body.textContent).toContain(newLink);
  });

  it('reads the mailboxes again when the one it used cannot send', async () => {
    serve({ emails: [refusal('EMAIL_REPLY_NOT_AVAILABLE', 'Email cannot be sent from this mailbox.')] });
    state.mailboxes.mockResolvedValueOnce(optionsWith(SUPPORT));
    state.mailboxes.mockResolvedValue(optionsWith({ ...SUPPORT, canSend: false, suggested: false }));
    await openAndSend();
    expect(state.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Email not sent', description: 'Email cannot be sent from this mailbox.' }),
    );
    expect(document.body.textContent).toContain('Email is off: nobody has signed in to send from a support mailbox.');
    expect(button('Send')?.disabled).toBe(true);
  });

  it('keeps only Send off while the mailboxes are read again', async () => {
    serve({ emails: [refusal('EMAIL_REPLY_NOT_AVAILABLE', 'Email cannot be sent from this mailbox.')] });
    let answerMailboxes: (value: unknown) => void = () => {};
    state.mailboxes.mockResolvedValueOnce(optionsWith(SUPPORT));
    state.mailboxes.mockReturnValueOnce(new Promise(resolve => (answerMailboxes = resolve)));
    await openAndSend();
    expect(state.toast).toHaveBeenCalledTimes(1);
    expect(button('Send')?.disabled).toBe(true);
    for (const label of ['Close', 'Copy Link']) expect(button(label)?.disabled).toBe(false);

    await act(async () => answerMailboxes(optionsWith({ ...HELPDESK, suggested: true })));
    await settle();
    expect(document.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe('helpdesk@msp.com');
    expect(button('Send')?.disabled).toBe(false);
  });

  it('does not read the mailboxes again when the connection comes back', async () => {
    await openDialog();
    await act(async () => {
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
    });
    await settle();
    expect(state.mailboxes).toHaveBeenCalledTimes(1);
  });

  it('offers no mailbox once reading them again fails', async () => {
    serve({ emails: [refusal('EMAIL_REPLY_NOT_AVAILABLE', 'Email cannot be sent from this mailbox.')] });
    state.mailboxes.mockResolvedValueOnce(optionsWith(SUPPORT));
    state.mailboxes.mockRejectedValue(new Error('boom'));
    await openAndSend();
    expect(document.body.textContent).toContain("Couldn't read the mailboxes an email can be sent from.");
    expect(button('Send')?.disabled).toBe(true);
  });

  it('sends nothing while Copy Link is still making the link', async () => {
    state.post.mockReturnValue(new Promise(() => {}));
    await openDialog();
    await type(emailInput(), 'client@example.com');
    await click('Copy Link');
    expect(button('Send')?.disabled).toBe(true);
  });

  it('shows an address the server refuses under the field, and takes a corrected one', async () => {
    serve({ emails: [refusal('VALIDATION_ERROR', 'Enter another email address', ['to']), delivery('SENT')] });
    await openAndSend();
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Enter another email address');
    expect(emailInput().getAttribute('aria-invalid')).toBe('true');
    expect(state.toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: 'Email not sent', description: 'Enter another email address' }),
    );

    await type(emailInput(), 'other@example.com');
    await click('Send');
    expect(emailsSent()[1]).toMatchObject({ to: 'other@example.com', link: LINK });
  });

  it('sends no email when the link cannot be made, and says why', async () => {
    state.post.mockResolvedValue({ ok: false, status: 502, data: { code: 'INSTALLER_FILE_UNAVAILABLE' }, error: 'x' });
    await openAndSend();
    expect(emailsSent()).toEqual([]);
    expect(state.toast).toHaveBeenCalledExactlyOnceWith({
      title: 'Email not sent',
      description: 'The installer could not be made right now. Try again in a few minutes.',
      variant: 'destructive',
    });
    expect(button('Send')?.disabled).toBe(false);
  });

  it('refuses an address that is not one', async () => {
    await render();
    await click('Send to Client');
    await type(emailInput(), 'client@');
    expect(document.body.textContent).toContain('Enter a valid email address');
    expect(button('Send')?.disabled).toBe(true);
  });

  it('makes one link per opening for Copy Link, copied within the click, and copies the same one again', async () => {
    state.post.mockResolvedValue({ ok: true, status: 201, data: { link: LINK } });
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
    await pressEnter(emailInput());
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
