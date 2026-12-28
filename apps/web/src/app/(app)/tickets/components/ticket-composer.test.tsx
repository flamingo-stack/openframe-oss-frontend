/**
 * The composer of a ticket that another person resolves while a reply is being written: it stays with the draft, locked,
 * and opens again on a reopen. A ticket that opens closed has none. A reply is a ticket write: without Manage on
 * Tickets (RBAC) the composer is locked and its placeholder says why.
 */

import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TicketComposer } from './ticket-composer';

const mode = vi.hoisted(() => ({ saas: true }));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isSaasTenantMode: () => mode.saas,
}));

type Gate = ComponentProps<typeof TicketComposer>['emailSide']['gate'];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  mode.saas = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const onSend = vi.fn(() => true);

function show(gate: Gate, props: Partial<ComponentProps<typeof TicketComposer>> = {}) {
  act(() =>
    root.render(
      <TicketComposer
        loading={false}
        isDirectMode
        isClosed={false}
        emailSide={{
          gate,
          reply: {
            channels: {
              chat: { available: true },
              email: { available: true, route: {}, cc: [] },
              fromEmail: true,
            },
            channel: 'email',
            onChannelChange: vi.fn(),
          },
        }}
        onSend={onSend}
        sending={false}
        requires={{ met: true, reason: 'Needs Manage on Tickets' }}
        {...props}
      />,
    ),
  );
}

const editor = () => container.querySelector<HTMLElement>('[role="textbox"]');
const sendButton = () => container.querySelector<HTMLButtonElement>('button[aria-label="Send message"]');

function type(text: string) {
  const el = editor();
  if (!el) throw new Error('no editor');
  act(() => {
    el.textContent = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe.each<Gate>(['on', 'off'])('TicketComposer with email-to-ticket %s', gate => {
  it('keeps the draft, locked, when the ticket is closed under it, and gives it back on a reopen', () => {
    show(gate, { loading: true });
    show(gate);
    type('A long reply');

    show(gate, { isClosed: true });
    expect(editor()?.textContent).toBe('A long reply');
    expect(editor()?.getAttribute('contenteditable')).toBe('false');
    expect(sendButton()?.disabled).toBe(true);

    show(gate);
    expect(editor()?.textContent).toBe('A long reply');
    expect(editor()?.getAttribute('contenteditable')).toBe('true');
    act(() => sendButton()?.click());
    expect(onSend).toHaveBeenCalledWith('A long reply');
  });

  it('is not drawn on a ticket that was closed when the page opened, or that the assistant handles', () => {
    show(gate, { loading: true });
    expect(editor()).not.toBeNull();
    show(gate, { isClosed: true });
    expect(editor()).toBeNull();
    show(gate, { isDirectMode: false });
    expect(editor()).toBeNull();
  });
});

describe.each<Gate>(['on', 'off'])('TicketComposer with email-to-ticket %s, without Manage on Tickets', gate => {
  it('is locked and says why', () => {
    show(gate, { requires: { met: false, reason: 'Needs Manage on Tickets' } });
    expect(editor()?.getAttribute('contenteditable')).toBe('false');
    expect(sendButton()?.disabled).toBe(true);
    expect(container.textContent).toContain('Needs Manage on Tickets');
  });
});

describe('TicketComposer before email-to-ticket answers', () => {
  it('is the reply composer, locked, on SaaS, where the flag is on everywhere', () => {
    show('loading');
    expect(container.innerHTML).toContain('Write your reply...');
    expect(editor()?.getAttribute('contenteditable')).toBe('false');
  });

  it('is the plain composer, locked, on a self-hosted tenant, which has no flags', () => {
    mode.saas = false;
    show('loading');
    expect(container.innerHTML).toContain('Enter your Message...');
    expect(editor()?.getAttribute('contenteditable')).toBe('false');
  });
});
