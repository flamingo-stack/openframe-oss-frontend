/**
 * Pins whose a mailbox is said to be (CU-17tkuw6h9rz): another customer's only when its Default Customer is set and is
 * not the customer the email goes to.
 */

import { expect, it, vi } from 'vitest';
import { fetchCustomerEmailOptions } from './customer-email-api';

const fetchQuery = vi.hoisted(() => vi.fn());

vi.mock('react-relay', () => ({ fetchQuery, graphql: () => ({}) }));
vi.mock('@/lib/relay', () => ({ getRelayEnvironment: () => ({}) }));

it.each([
  { is: 'this customer', customerOwn: true, defaultOrganization: { name: 'Acme' }, otherCustomer: null },
  { is: 'another customer', customerOwn: false, defaultOrganization: { name: 'Globex' }, otherCustomer: 'Globex' },
  { is: 'not set', customerOwn: false, defaultOrganization: null, otherCustomer: null },
])(
  'names the Default Customer of a mailbox only when it is another one: $is',
  async ({ customerOwn, defaultOrganization, otherCustomer }) => {
    const mailbox = { id: 'mailbox-1', supportAddress: 'support@msp.com', defaultOrganization };
    const outboundEmailOptions = {
      available: true,
      unavailableReason: null,
      mailboxes: [{ mailbox, canSend: true, suggested: true, customerOwn }],
      recipients: [],
    };
    fetchQuery.mockReturnValue({ toPromise: () => Promise.resolve({ outboundEmailOptions }) });

    const { mailboxes } = await fetchCustomerEmailOptions('org-1');
    expect(mailboxes).toEqual([
      { id: 'mailbox-1', address: 'support@msp.com', canSend: true, suggested: true, otherCustomer },
    ]);
  },
);
