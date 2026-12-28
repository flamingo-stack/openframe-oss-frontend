/**
 * What the ticket's Requester section says (17tkuw6e7w3; backend spec 17tkuw64b10 A8, A19, A20): the person and who
 * linked them, "Requester unknown" when there is none, a removed contact's stored name and phone with no user page, the
 * person's other open tickets, and the words for each refusal.
 */
import { describe, expect, it } from 'vitest';
import {
  howWeKnowLabel,
  howWeKnowShortLabel,
  isRequesterRefusal,
  otherOpenTickets,
  REQUESTER_UNKNOWN,
  requesterRefusalMessage,
  requesterRows,
} from './requester-presentation';
import type { TicketRequester } from './ticket-requester-query';

const PRIYA: TicketRequester = {
  requesterSource: 'TECHNICIAN_PICK',
  requesterPerson: {
    profileId: 'person-1',
    displayName: 'Priya Raman',
    jobTitle: 'Operations Manager',
    email: 'p.raman@northwind.co',
    phones: [
      { number: '+44 7700 900412', type: 'MOBILE' },
      { number: '+44 20 7946 0321', type: 'WORK' },
    ],
  },
};

/** Each row as `label: text (href)`, the way it reads. */
function read(requester: TicketRequester, alsoOpen: Parameters<typeof requesterRows>[1] = null): string[] {
  return requesterRows(requester, alsoOpen).map(row => {
    const value = row.value as { text: string; href?: string };
    return `${row.label}: ${value.text}${value.href ? ` (${value.href})` : ''}`;
  });
}

describe('howWeKnowLabel', () => {
  it('says, under a name in a list, how the requester is known, and nothing when there is none', () => {
    expect(howWeKnowLabel('TECHNICIAN_PICK')).toBe('Picked by a technician');
    expect(howWeKnowLabel('EMAIL_SENDER')).toBe('Matched from the email sender');
    expect(howWeKnowLabel(null)).toBeNull();
  });

  it('is shorter in its own column', () => {
    expect(howWeKnowShortLabel('TECHNICIAN_PICK')).toBe('Picked by technician');
    expect(howWeKnowShortLabel('EMAIL_SENDER')).toBe('Email sender');
    expect(howWeKnowShortLabel(null)).toBeNull();
  });
});

describe('requesterRows', () => {
  it('shows the name (a link to the person), job title, email, each phone by its type and who linked them', () => {
    expect(read(PRIYA)).toEqual([
      'Name: Priya Raman (/users/details?id=person-1)',
      'Job Title: Operations Manager',
      'Email: p.raman@northwind.co (mailto:p.raman@northwind.co)',
      'Mobile: +44 7700 900412 (tel:+447700900412)',
      'Work: +44 20 7946 0321 (tel:+442079460321)',
      'Linked By: Technician',
    ]);
  });

  it('reads "Requester unknown" for a ticket with none, and nothing else', () => {
    expect(read({ requesterSource: null, requesterPerson: null })).toEqual([`Name: ${REQUESTER_UNKNOWN}`]);
  });

  it('keeps only the stored name and phone of a removed contact, with no user page to open', () => {
    const removed: TicketRequester = {
      requesterSource: 'EMAIL_SENDER',
      requesterPerson: {
        profileId: null,
        displayName: 'Tom Hale',
        jobTitle: null,
        email: null,
        phones: [{ number: '+44 7700 900111', type: null }],
      },
    };

    expect(read(removed)).toEqual([
      'Name: Tom Hale',
      'Phone: +44 7700 900111 (tel:+447700900111)',
      'Linked By: Email',
      'Profile: Contact removed',
    ]);
  });

  it('lists the other open tickets by number (a title only where there is none), then how many more on the person’s Tickets tab', () => {
    const rows = read(PRIYA, {
      tickets: [
        { ticketId: 't-42', ticketNumber: 1042, title: 'New starter needs a laptop' },
        { ticketId: 't-43', ticketNumber: 1043, title: null },
        { ticketId: 't-44', ticketNumber: null, title: 'Docking station keeps dropping' },
      ],
      more: 3,
    }).slice(-4);

    expect(rows).toEqual([
      'Also Open: 1042 (/tickets/dialog?id=t-42)',
      ': 1043 (/tickets/dialog?id=t-43)',
      ': Docking station keeps dropping (/tickets/dialog?id=t-44)',
      ': 3 more (/users/details?id=person-1&tab=tickets)',
    ]);
  });
});

describe('otherOpenTickets', () => {
  const page = [
    { ticketId: 'this', ticketNumber: 1, title: 'This one' },
    { ticketId: 'a', ticketNumber: 2, title: 'A' },
    { ticketId: 'b', ticketNumber: 3, title: 'B' },
  ];

  it('leaves this ticket out of the list and of the count', () => {
    expect(otherOpenTickets(page, 10, 'this', 5)).toEqual({ tickets: page.slice(1), more: 7 });
  });

  it('counts every match when this ticket is not among them (it is closed)', () => {
    expect(otherOpenTickets(page.slice(1), 10, 'this', 1)).toEqual({ tickets: [page[1]], more: 9 });
  });

  it('says no more when the page holds them all', () => {
    expect(otherOpenTickets(page, 3, 'this', 5)).toEqual({ tickets: page.slice(1), more: 0 });
  });
});

describe('requester refusals (A8)', () => {
  it.each([
    ['TICKET_REQUESTER_FORBIDDEN', 'Only a technician can set the requester.'],
    ['TICKET_REQUESTER_DISABLED', 'Requesters are not turned on for this workspace yet.'],
    ['TICKET_REQUESTER_NOT_FOUND', 'This person is no longer in the Users list. Pick someone else.'],
    [
      'TICKET_REQUESTER_NOT_ELIGIBLE',
      'This person cannot be a requester: they are deprovisioned or marked Not a person.',
    ],
    ['TICKET_REQUESTER_OTHER_CUSTOMER', "This person is not at the ticket's customer. Pick a person at this customer."],
  ])('%s is a requester refusal and says so in its own words', (code, words) => {
    expect(isRequesterRefusal({ code })).toBe(true);
    expect(requesterRefusalMessage({ code, message: 'server text' })).toBe(words);
  });

  it('leaves any other refusal to the server’s message', () => {
    expect(isRequesterRefusal({ code: 'TICKET_NOT_FOUND' })).toBe(false);
    expect(isRequesterRefusal({ code: null })).toBe(false);
    expect(requesterRefusalMessage({ code: 'TICKET_NOT_FOUND', message: 'Ticket not found' })).toBe('Ticket not found');
  });
});
