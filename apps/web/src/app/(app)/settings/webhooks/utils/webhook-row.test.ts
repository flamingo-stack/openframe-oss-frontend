import { describe, expect, it, vi } from 'vitest';

// The tags need the Relay transform, which vitest lacks: a fragment's ref is its data here.
vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: (_fragment: unknown, ref: unknown) => ref }));

import { eventTypesSummary, groupEventTypes } from './webhook-event-types';
import { toWebhookInput, webhookFormSchema, webhookFormValues } from './webhook-form';
import { toWebhookRow } from './webhook-row';
import { webhookNotice } from './webhook-status';

const ENDPOINT = {
  id: 'w1',
  url: 'https://hooks.example.test/in',
  description: 'Helpdesk',
  eventTypes: ['*'],
  status: 'ENABLED',
  disabledReason: null,
  disabledAt: null,
  failingSince: null,
  lastSuccessAt: null,
  lastFailureAt: null,
  previousSecretExpiresAt: null,
};
const row = (change: Partial<Record<keyof typeof ENDPOINT, unknown>> = {}) =>
  toWebhookRow({ ...ENDPOINT, ...change } as never);

const AT = '2026-12-20T10:00:00Z';
const LATER = '2026-12-21T10:00:00Z';
const FIVE_DAYS = 5 * 86_400;

describe('toWebhookRow', () => {
  it.each([
    ['active', {}],
    ['failing', { failingSince: AT }],
    ['turnedOff', { status: 'DISABLED', disabledReason: 'FAILING', failingSince: AT }],
    ['turnedOff', { status: 'DISABLED', disabledReason: 'GONE' }],
    ['inactive', { status: 'DISABLED', disabledReason: 'USER' }],
    ['inactive', { status: 'DISABLED', disabledReason: null }],
  ])('is %s for %o', (state, change) => {
    expect(row(change).state).toBe(state);
  });

  it('takes the later of the last success and the last failure', () => {
    expect(row().lastDelivery).toBeNull();
    expect(row({ lastSuccessAt: AT, lastFailureAt: LATER }).lastDelivery).toEqual({
      at: new Date(LATER),
      delivered: false,
    });
    expect(row({ lastSuccessAt: LATER, lastFailureAt: AT }).lastDelivery?.delivered).toBe(true);
    expect(row({ lastFailureAt: AT }).lastDelivery?.delivered).toBe(false);
  });

  it("is named by its address's host without a name of its own", () => {
    expect(row({ description: ' ' }).name).toBe('hooks.example.test');
  });
});

describe('webhookNotice', () => {
  it('says nothing of a webhook that delivers', () => {
    expect(webhookNotice(row(), FIVE_DAYS)).toBeNull();
  });

  it("names the workspace's own limit, and 410 where that is the reason", () => {
    expect(webhookNotice(row({ failingSince: AT }), FIVE_DAYS)?.description).toContain('after 5 days');
    const turnedOff = { status: 'DISABLED', disabledAt: AT };
    expect(webhookNotice(row({ ...turnedOff, disabledReason: 'FAILING' }), 2 * 86_400)?.description).toContain(
      'for 2 days',
    );
    expect(webhookNotice(row({ ...turnedOff, disabledReason: 'GONE' }), FIVE_DAYS)?.description).toContain('410');
  });
});

describe('event types', () => {
  it('groups the catalogue by the part before the dot and keeps a chosen type it no longer has', () => {
    const catalogue = [{ name: 'ticket.created' }, { name: 'incident.opened' }, { name: 'ticket.closed' }];
    expect(groupEventTypes(catalogue, ['*', 'ticket.created', 'device.lost'])).toEqual([
      { label: 'Ticket', options: [{ name: 'ticket.created' }, { name: 'ticket.closed' }] },
      { label: 'Incident', options: [{ name: 'incident.opened' }] },
      { label: 'Device', options: [{ name: 'device.lost' }] },
    ]);
  });

  it('sums them up for the list', () => {
    expect(eventTypesSummary(['*'])).toEqual({ text: 'All events' });
    expect(eventTypesSummary(['ticket.created', 'ticket.closed'])).toEqual({ text: '2 events', groups: 'Ticket' });
  });
});

describe('the webhook form', () => {
  const values = { url: 'https://a.example.test/x', name: '', eventsMode: 'all' as const, eventTypes: [] };
  const messages = (change: object) =>
    webhookFormSchema.safeParse({ ...values, ...change }).error?.issues.map(issue => [issue.path[0], issue.message]);

  it('takes only an https address', () => {
    expect(messages({})).toBeUndefined();
    for (const url of ['http://a.example.test', 'a.example.test', 'ftp://a']) {
      expect(messages({ url })).toEqual([['url', 'Enter an address that starts with https://']]);
    }
    expect(messages({ url: ' ' })).toEqual([['url', 'Enter the address']]);
  });

  it('asks for an event once they are chosen one by one', () => {
    expect(messages({ eventsMode: 'choose' })).toEqual([['eventTypes', 'Choose at least one event']]);
  });

  it('sends the host as an empty name, and * for all events', () => {
    expect(toWebhookInput(values)).toEqual({
      url: values.url,
      description: 'a.example.test',
      eventTypes: ['*'],
    });
    expect(toWebhookInput({ ...values, name: 'PSA', eventsMode: 'choose', eventTypes: ['ticket.created'] })).toEqual({
      url: values.url,
      description: 'PSA',
      eventTypes: ['ticket.created'],
    });
  });

  it('opens an existing webhook with its own choice', () => {
    expect(webhookFormValues(row())).toMatchObject({ eventsMode: 'all', eventTypes: [] });
    expect(webhookFormValues(row({ eventTypes: ['ticket.created'] }))).toMatchObject({
      eventsMode: 'choose',
      eventTypes: ['ticket.created'],
    });
  });
});
