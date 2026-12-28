import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TicketEmail } from './ticket-email-query';

const flag = vi.hoisted(() => ({ gate: 'on' }));
const read = vi.hoisted(() => ({ data: undefined as unknown }));

vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagGate: () => flag.gate }));
vi.mock('./use-ticket-email', () => ({ useTicketEmail: () => ({ data: read.data }) }));

import { useTicketEmailSide } from './use-ticket-email-side';

const FROM_EMAIL: TicketEmail = {
  id: 't1',
  emailOrigin: { mailboxAddress: 'support@acme.test', senderAddress: 'jane@customer.test', cc: [] },
  requester: null,
  emailReply: null,
  chatReplyAvailable: false,
};

let container: HTMLDivElement;
let root: Root;

function Probe() {
  return useTicketEmailSide('t1', { closed: false }).unmatchedSender ?? 'none';
}

function unmatchedSender(email: TicketEmail | null | undefined, gate = 'on') {
  flag.gate = gate;
  read.data = email;
  act(() => root.render(<Probe />));
  return container.textContent;
}

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('the sender who can still be added as a contact', () => {
  it('is who wrote the email, while it matched nobody', () => {
    expect(unmatchedSender(FROM_EMAIL)).toBe('jane@customer.test');
  });

  it('is none once the sender was matched: their address is taken, whoever the ticket’s requester is now', () => {
    const requester = { name: null, email: null, matchedAddress: 'jane@customer.test', linkedDevices: [] };
    expect(unmatchedSender({ ...FROM_EMAIL, requester })).toBe('none');
  });

  it('is none on a ticket not from email, before the email side is read, and with email-to-ticket off', () => {
    expect(unmatchedSender({ ...FROM_EMAIL, emailOrigin: null })).toBe('none');
    expect(unmatchedSender(undefined)).toBe('none');
    expect(unmatchedSender(FROM_EMAIL, 'off')).toBe('none');
  });
});
