/**
 * Email Customer's dialog, over react-query and react-hook-form, with the saas-api calls faked.
 *
 * What matters:
 * - Subject and Text wait for the draft under their skeletons; a draft read again never overwrites what was typed
 * - From shows only when more than one mailbox can send, and the send names a mailbox only then
 * - past 200 / 10,000 characters the counter says so and Send is off; a blank field says what it needs
 * - a double click queues one email; the queued answer closes the dialog with its toast and refreshes What Was Done
 * - while a send is on its way the dialog cannot be closed (reopened, it could send a second email)
 * - only a known refusal says "not sent"; any other failure says the email may have been queued and refreshes
 * - when no email can go, the reason is shown, the form is off, and Copy still copies the draft
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_GONE_MESSAGE, SessionGoneError } from '@/lib/session-health';
import { UPDATE_REQUIRED_MESSAGE, UpdateRequiredError } from '@/lib/version-check';
import type { CustomerEmailDraft, CustomerEmailMailbox, CustomerEmailOptions } from './customer-email-api';
import { IncidentCustomerEmailDialog } from './incident-customer-email-dialog';

const fetchCustomerEmailOptions = vi.hoisted(() => vi.fn());
const fetchCustomerEmailDraft = vi.hoisted(() => vi.fn());
const sendCustomerEmail = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => vi.fn());
const copy = vi.hoisted(() => vi.fn());

vi.mock('./customer-email-api', () => ({ fetchCustomerEmailOptions, fetchCustomerEmailDraft, sendCustomerEmail }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useToast: () => ({ toast }),
  useCopyToClipboard: () => ({ copy, copied: false }),
}));
vi.mock('@/app/components/shared/simple-modal', () => ({
  SimpleModal: ({ children, footer, onClose }: { children: ReactNode; footer: ReactNode; onClose: () => void }) => (
    <>
      <button type="button" aria-label="Close dialog" onClick={onClose} />
      {children}
      {footer}
    </>
  ),
}));

// The To field's tag row measures itself; jsdom has no `ResizeObserver`, and nothing here depends on the measurement.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const GROUP_ID = 'SW5zaWdodEdyb3VwOmdyb3VwLTE';
const ORGANIZATION_ID = 'customer-1';

const MAILBOX: CustomerEmailMailbox = {
  id: 'mailbox-1',
  address: 'help@msp.test',
  canSend: true,
  suggested: true,
  otherCustomer: null,
};
const SECOND_MAILBOX: CustomerEmailMailbox = {
  id: 'mailbox-2',
  address: 'alerts@msp.test',
  canSend: true,
  suggested: false,
  otherCustomer: null,
};
const SIGNED_OUT_MAILBOX: CustomerEmailMailbox = {
  id: 'mailbox-3',
  address: 'old@msp.test',
  canSend: false,
  suggested: false,
  otherCustomer: null,
};

function optionsWith(overrides: Partial<CustomerEmailOptions> = {}): CustomerEmailOptions {
  return {
    available: true,
    unavailableReason: null,
    mailboxes: [MAILBOX],
    recipients: [
      { address: 'ceo@customer.test', name: 'Casey Owner', title: 'CEO', suggested: true },
      { address: 'it@customer.test', name: null, title: null, suggested: false },
    ],
    ...overrides,
  };
}

const DRAFT: CustomerEmailDraft = {
  subject: 'Customer: Disk not encrypted — we are on it',
  text: 'Hello,\n\nWe are on it.',
};

/** A promise the test settles when it chooses. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

let root: Root;
let container: HTMLDivElement;
let queryClient: QueryClient;
const onClose = vi.fn();
const onQueued = vi.fn();

async function settle() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

async function open() {
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <IncidentCustomerEmailDialog
          groupId={GROUP_ID}
          organizationId={ORGANIZATION_ID}
          onClose={onClose}
          onQueued={onQueued}
        />
      </QueryClientProvider>,
    );
  });
  await settle();
  await settle();
}

const subjectField = () => container.querySelector<HTMLInputElement>('input[name="subject"]');
const textField = () => container.querySelector<HTMLTextAreaElement>('textarea[name="text"]');
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label);
const sendButton = () => button('Send') as HTMLButtonElement;
const closeButton = () => container.querySelector<HTMLButtonElement>('button[aria-label="Close dialog"]') ?? undefined;

const UNCONFIRMED = {
  title: 'Send not confirmed',
  description: 'The email may have been queued. Check What Was Done before sending it again.',
  variant: 'destructive',
};

function graphqlErrorWith(code: string) {
  return Object.assign(new Error('No data returned'), {
    source: { errors: [{ message: 'refused', extensions: { code } }] },
  });
}

// React listens to the native `input` event; the value setter must be the prototype's, not React's tracked one.
async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
}

async function click(target: HTMLButtonElement | undefined) {
  expect(target).toBeTruthy();
  await act(async () => target?.click());
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  fetchCustomerEmailOptions.mockResolvedValue(optionsWith());
  fetchCustomerEmailDraft.mockResolvedValue(DRAFT);
  sendCustomerEmail.mockResolvedValue({ emailId: 'email-1' });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  queryClient.clear();
  vi.clearAllMocks();
});

describe('Email Customer dialog', () => {
  it('draws Subject and Text as skeletons until the draft is written, then fills them', async () => {
    const draft = deferred<CustomerEmailDraft>();
    fetchCustomerEmailDraft.mockReturnValue(draft.promise);
    await open();

    expect(fetchCustomerEmailDraft).toHaveBeenCalledWith(GROUP_ID);
    expect(fetchCustomerEmailOptions).toHaveBeenCalledWith(ORGANIZATION_ID);
    expect(subjectField()?.hidden).toBe(true);
    expect(textField()?.hidden).toBe(true);
    expect(container.textContent).toContain('Writing the draft');
    expect(sendButton().disabled).toBe(true);

    await act(async () => draft.resolve(DRAFT));
    await settle();

    expect(subjectField()?.hidden).toBe(false);
    expect(subjectField()?.value).toBe(DRAFT.subject);
    expect(textField()?.value).toBe(DRAFT.text);
    expect(sendButton().disabled).toBe(false);
  });

  it('keeps what was typed when the draft is read again', async () => {
    await open();
    await type(subjectField() as HTMLInputElement, 'My own subject');

    fetchCustomerEmailDraft.mockResolvedValue({ subject: 'A later draft', text: 'A later text' });
    await act(async () => {
      await queryClient.refetchQueries();
    });
    await settle();

    expect(subjectField()?.value).toBe('My own subject');
    expect(textField()?.value).toBe('A later text');
  });

  it('hides From when one mailbox can send, and sends no mailbox', async () => {
    fetchCustomerEmailOptions.mockResolvedValue(optionsWith({ mailboxes: [MAILBOX, SIGNED_OUT_MAILBOX] }));
    await open();

    expect(container.textContent).not.toContain('From');
    await click(sendButton());
    await settle();

    expect(sendCustomerEmail).toHaveBeenCalledWith({
      id: GROUP_ID,
      to: ['ceo@customer.test'],
      subject: DRAFT.subject,
      text: DRAFT.text,
    });
  });

  it('shows From when several mailboxes can send, and sends the suggested one', async () => {
    fetchCustomerEmailOptions.mockResolvedValue(
      optionsWith({ mailboxes: [MAILBOX, SECOND_MAILBOX, SIGNED_OUT_MAILBOX] }),
    );
    await open();

    expect(container.textContent).toContain('From');
    await click(sendButton());
    await settle();

    expect(sendCustomerEmail).toHaveBeenCalledWith(expect.objectContaining({ mailboxId: MAILBOX.id }));
  });

  it('counts each field against its limit and turns Send off past it', async () => {
    await open();

    await type(subjectField() as HTMLInputElement, 's'.repeat(200));
    expect(container.textContent).toContain('200/200');
    expect(sendButton().disabled).toBe(false);

    await type(subjectField() as HTMLInputElement, 's'.repeat(201));
    expect(container.textContent).toContain('201/200');
    expect(sendButton().disabled).toBe(true);

    await type(subjectField() as HTMLInputElement, 'Fine again');
    await type(textField() as HTMLTextAreaElement, 't'.repeat(10_001));
    expect(container.textContent).toContain('10,001/10,000');
    expect(sendButton().disabled).toBe(true);
  });

  it('says what a blank subject or text needs, and turns Send off', async () => {
    await open();

    await type(subjectField() as HTMLInputElement, '   ');
    expect(container.textContent).toContain('Write a subject.');
    expect(sendButton().disabled).toBe(true);

    await type(textField() as HTMLTextAreaElement, '');
    expect(container.textContent).toContain('Write the email.');
  });

  it('says what a field needs when it is cleared back to empty after the draft failed', async () => {
    fetchCustomerEmailDraft.mockRejectedValue(new Error('No draft came back.'));
    await open();
    expect(container.textContent).toContain("Couldn't write the draft.");

    await type(subjectField() as HTMLInputElement, 'Typed');
    await type(subjectField() as HTMLInputElement, '');
    expect(container.textContent).toContain('Write a subject.');
    expect(sendButton().disabled).toBe(true);
  });

  it('opens with at most 20 suggested contacts, and its toast counts them', async () => {
    const recipients = Array.from({ length: 25 }, (_, index) => ({
      address: `person-${index}@customer.test`,
      name: null,
      title: null,
      suggested: true,
    }));
    fetchCustomerEmailOptions.mockResolvedValue(optionsWith({ recipients }));
    await open();
    await click(sendButton());
    await settle();

    expect(sendCustomerEmail.mock.calls[0]?.[0].to).toHaveLength(20);
    expect(toast).toHaveBeenCalledWith({
      title: 'Email queued',
      description: 'Email queued to 20 contacts. Its result shows in What Was Done.',
      variant: 'success',
    });
  });

  it('queues one email for a double click, then closes with its toast and refreshes What Was Done', async () => {
    const queued = deferred<{ emailId: string }>();
    sendCustomerEmail.mockReturnValue(queued.promise);
    await open();

    await act(async () => {
      sendButton().click();
      sendButton().click();
    });
    await settle();
    expect(sendCustomerEmail).toHaveBeenCalledTimes(1);
    expect(sendButton().disabled).toBe(true);

    await act(async () => queued.resolve({ emailId: 'email-1' }));
    await settle();

    expect(toast).toHaveBeenCalledWith({
      title: 'Email queued',
      description: 'Email queued to ceo@customer.test. Its result shows in What Was Done.',
      variant: 'success',
    });
    expect(onQueued).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('cannot be closed while a send is on its way', async () => {
    const queued = deferred<{ emailId: string }>();
    sendCustomerEmail.mockReturnValue(queued.promise);
    await open();
    await click(sendButton());
    await settle();

    expect((button('Cancel') as HTMLButtonElement).disabled).toBe(true);
    await click(closeButton());
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => queued.resolve({ emailId: 'email-1' }));
    await settle();
    expect(onClose).toHaveBeenCalledTimes(1);
    await click(closeButton());
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('says the email may have been queued when no answer comes back, and keeps the form', async () => {
    sendCustomerEmail.mockRejectedValue(new Error('Relay fetch timed out after 30000ms'));
    await open();
    await click(sendButton());
    await settle();

    expect(toast).toHaveBeenCalledWith(UNCONFIRMED);
    expect(onQueued).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(sendButton().disabled).toBe(false);
  });

  it('says the email may have been queued for a server error it does not know, and refreshes What Was Done', async () => {
    sendCustomerEmail.mockRejectedValue(graphqlErrorWith('INTERNAL_ERROR'));
    await open();
    await click(sendButton());
    await settle();

    expect(toast).toHaveBeenCalledWith(UNCONFIRMED);
    expect(onQueued).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    ['a bundle too old', new UpdateRequiredError(), UPDATE_REQUIRED_MESSAGE],
    ['a workspace gone', new SessionGoneError(), SESSION_GONE_MESSAGE],
  ])('says not sent when the app stopped the send (%s)', async (_case, error, message) => {
    sendCustomerEmail.mockRejectedValue(error);
    await open();
    await click(sendButton());
    await settle();

    expect(toast).toHaveBeenCalledWith({ title: 'Email not sent', description: message, variant: 'destructive' });
    expect(onQueued).not.toHaveBeenCalled();
  });

  it.each([
    ['VALIDATION_ERROR', 'Check the recipients, the subject and the text, then send again.'],
    ['NOT_FOUND', 'This incident no longer exists.'],
    ['FORBIDDEN', 'Only an admin or the owner can email the customer.'],
    ['UNAUTHORIZED', 'Only a signed-in technician can email the customer.'],
    ['INVALID_ID', 'This incident or the mailbox could not be found. Reload the page and try again.'],
  ])('keeps the form open on %s with its copy', async (code, copyText) => {
    sendCustomerEmail.mockRejectedValue(graphqlErrorWith(code));
    await open();
    await click(sendButton());
    await settle();

    expect(toast).toHaveBeenCalledWith({ title: 'Email not sent', description: copyText, variant: 'destructive' });
    expect(onQueued).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(subjectField()?.value).toBe(DRAFT.subject);
  });

  it.each([
    [
      'NO_MAILBOX',
      'No support mailbox is connected. Connect one in Settings → Email to ticket.',
      '/settings/email-to-ticket',
    ],
    ['MAILBOX_CANNOT_SEND', 'Email is off: nobody has signed in to send from a support mailbox.', undefined],
    ['NO_RECIPIENT', 'No contact of this customer has an email address.', undefined],
  ])(
    'when no email can go (%s) says why, turns To and Send off and copies the draft as changed',
    async (reason, copyText, settingsHref) => {
      fetchCustomerEmailOptions.mockResolvedValue(
        optionsWith({ available: false, unavailableReason: reason, mailboxes: [], recipients: [] }),
      );
      await open();

      const notice = container.querySelector('p[role="status"]');
      expect(notice?.textContent).toBe(copyText);
      expect(notice?.querySelector('a')?.getAttribute('href')).toBe(settingsHref);
      expect(container.querySelector<HTMLInputElement>('input:not([name])')?.disabled).toBe(true);
      expect(subjectField()?.disabled).toBe(false);
      expect(textField()?.disabled).toBe(false);
      expect(sendButton().disabled).toBe(true);

      await type(textField() as HTMLTextAreaElement, 'Hello,\n\nWe are on it. Call us if it gets worse.');
      await click(button('Copy') as HTMLButtonElement);
      expect(copy).toHaveBeenCalledWith(`${DRAFT.subject}\n\nHello,\n\nWe are on it. Call us if it gets worse.`);
      expect(sendButton().disabled).toBe(true);
      expect(sendCustomerEmail).not.toHaveBeenCalled();
    },
  );
});
