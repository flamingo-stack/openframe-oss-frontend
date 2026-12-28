// Who may save a ticket of no customer (RBAC customer scope, CU-17tkuw6b742): the backend refuses one to a person limited
// to some customers unless it is their own, so the form asks for the customer first.

import { describe, expect, it, vi } from 'vitest';
import { type CreateTicketFormData, ticketFormSchema } from './create-ticket.types';

// The barrel drags the pickers (and their Relay `graphql` tags) in.
vi.mock('@/components/assignments', () => vi.importActual('@/components/assignments/schema'));

const TICKET: CreateTicketFormData = {
  title: 'VPN',
  description: '',
  type: 'text',
  tagIds: [],
  assignKnowledgeBase: false,
  assignments: {},
};

function issues(limitedTo: string | null, ticket: Partial<CreateTicketFormData>, isEditMode = false) {
  const result = ticketFormSchema(isEditMode, limitedTo).safeParse({ ...TICKET, ...ticket });
  return result.success ? [] : result.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`);
}

const NO_CUSTOMER = 'organizationId: Select a customer, or assign the ticket to yourself';

describe.each([
  ['a new ticket', false],
  ['an edit', true],
])('%s of a person limited to some customers', (_name, isEditMode) => {
  it.each<[string, Partial<CreateTicketFormData>, string[]]>([
    ['no customer, no assignee', {}, [NO_CUSTOMER]],
    ['the customer cleared (null)', { organizationId: null, assignedTo: null }, [NO_CUSTOMER]],
    ["no customer, somebody else's", { assignedTo: 'u2' }, [NO_CUSTOMER]],
    ['no customer, their own', { assignedTo: 'u1' }, []],
    ['a customer', { organizationId: 'org-1', assignedTo: 'u2' }, []],
    ['a device', { deviceId: 'd1' }, []],
  ])('%s', (_case, ticket, expected) => {
    expect(issues('u1', ticket, isEditMode)).toEqual(expected);
  });
});

it('says it beside the other errors, at the first Save', () => {
  expect(issues('u1', { title: '' })).toEqual(['title: Title is required', NO_CUSTOMER]);
});

it('asks for the customer while the id of the limited person is not known yet: whose ticket it is cannot be told', () => {
  expect(issues('', { assignedTo: 'u1' })).toEqual([NO_CUSTOMER]);
  expect(issues('', { assignedTo: '' })).toEqual([NO_CUSTOMER]);
  expect(issues('', { organizationId: 'org-1' })).toEqual([]);
});

it('a person with every customer saves a ticket of none, as before', () => {
  expect(issues(null, {})).toEqual([]);
  expect(issues(null, { assignedTo: 'u2' }, true)).toEqual([]);
});
