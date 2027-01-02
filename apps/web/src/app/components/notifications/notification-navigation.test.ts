import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Notification } from '@flamingo-stack/openframe-frontend-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { useAppLinksStore } from '../app-links/app-links-store';
import {
  followNotificationTap,
  natsNotificationRawId,
  NOTIFICATION_ACTION_FIELDS,
  notificationTargetsLocation,
  resolveNatsNotificationAction,
  resolveNotificationAction,
  resolvePushNotificationAction,
  tappedNotificationId,
} from './notification-navigation';

// The tenant host is what tells a link into the app from one out of it. Unset, the page's own
// origin stands in, and jsdom's is plain http, which no announcement link can match.
const tenant = vi.hoisted(() => ({ host: '' }));
vi.mock('@/lib/runtime-config', () => ({
  runtimeEnv: { tenantHostUrl: () => tenant.host, sharedHostUrl: () => 'https://openframe.ai' },
}));

/** The route each transport's tap would push; these tests pin the routes, not the action shape. */
const pushRoute = (data: unknown) => resolvePushNotificationAction(data)?.route ?? null;
const natsRoute = (payload: unknown) => resolveNatsNotificationAction(payload)?.route ?? null;

/**
 * The push payload is a FLAT map; the NATS envelope carries `type` + `attributes`. Both feed
 * one mapping, and the push half is the one the backend can truncate — these pin the shape
 * contract rather than the routes themselves.
 */
describe('resolvePushNotificationAction', () => {
  it('routes a ticket notification from the flat FCM data keys', () => {
    expect(pushRoute({ type: 'TICKET_ASSIGNED', ticketId: 't-1' })).toBe('/tickets/dialog?id=t-1');
  });

  it('lands a new ticket message on the chat tab', () => {
    expect(pushRoute({ type: 'CUSTOMER_MESSAGE_PUBLISHED', ticketId: 't-1' })).toBe('/tickets/dialog?id=t-1&tab=chat');
  });

  it('routes a ticket-linked approval request to its ticket', () => {
    const data = { type: 'TICKET_APPROVAL_REQUEST', ticketId: 't-1', dialogId: 'd-1', approvalRequestId: 'a-1' };
    expect(pushRoute(data)).toBe('/tickets/dialog?id=t-1&tab=chat');
  });

  it('URL-encodes ids rather than pasting them into the path', () => {
    expect(pushRoute({ type: 'TICKET_ASSIGNED', ticketId: 'a b&c=1' })).toBe('/tickets/dialog?id=a+b%26c%3D1');
  });

  // buildData drops any serialized blob whole once the payload outgrows FCM's budget.
  // Routing must survive that, which is why it reads the flat ids only.
  it('ignores a serialized context blob and routes on the flat ids alone', () => {
    const withBlob = {
      type: 'TICKET_ASSIGNED',
      ticketId: 't-1',
      context: JSON.stringify({ type: 'TICKET_ASSIGNED', ticketId: 't-OTHER' }),
    };
    expect(pushRoute(withBlob)).toBe('/tickets/dialog?id=t-1');
    const { context, ...dropped } = withBlob;
    expect(pushRoute(dropped)).toBe('/tickets/dialog?id=t-1');
  });

  // The spec contract asks that "an unfamiliar string still routes by ids ... new types will
  // appear without a client release". A ticket id names a ticket whatever the type is called,
  // so an unknown type opens it. Deliberately narrow: only `ticketId` degrades. A bare
  // `dialogId` still yields null unless the category says Mingo — see the unknown-type tests below.
  it('routes an unrecognised type by its ticket id', () => {
    expect(pushRoute({ type: 'SOMETHING_SHIPPED_LATER', ticketId: 't-1' })).toBe('/tickets/dialog?id=t-1');
  });

  it('yields null for a missing id and a junk payload', () => {
    expect(pushRoute({ type: 'TICKET_ASSIGNED' })).toBeNull();
    expect(pushRoute({ type: 'TICKET_ASSIGNED', ticketId: '' })).toBeNull();
    expect(pushRoute(undefined)).toBeNull();
    expect(pushRoute('not an object')).toBeNull();
  });
});

describe('Memory notifications', () => {
  const type = 'MINGO_SHARED_MEMORY_RULE_CHANGED';
  it('routes customer changes to the Customer Memory tab', () => {
    expect(natsRoute({ type, attributes: { destination: 'CUSTOMER_MEMORY', organizationId: 'org-1' } })).toBe(
      '/customers/details?id=org-1&tab=memory',
    );
  });

  it('routes workspace Memory changes from a push', () => {
    expect(pushRoute({ type, destination: 'MEMORY_SETTINGS' })).toBe('/mingo/memory');
  });
});

describe('resolveNatsNotificationAction', () => {
  it('reads the ids out of the envelope attributes', () => {
    expect(natsRoute({ type: 'TICKET_ASSIGNED', attributes: { ticketId: 't-1' } })).toBe('/tickets/dialog?id=t-1');
    expect(natsRoute({})).toBeNull();
  });

  it('ignores a legacy context on the envelope', () => {
    // The typed context is retired; a push that still carries one (or only one) routes on
    // `type` + `attributes` alone rather than on what the context says.
    expect(natsRoute({ context: { type: 'TICKET_ASSIGNED', ticketId: 't-1' } })).toBeNull();
    expect(
      natsRoute({
        type: 'TICKET_ASSIGNED',
        attributes: { ticketId: 'from-attributes' },
        context: { type: 'TICKET_ASSIGNED', ticketId: 'from-context' },
      }),
    ).toBe('/tickets/dialog?id=from-attributes');
  });
});

/**
 * `insightId` is the STORED id; the incident page's `insight(id:)` takes the Relay global
 * id only, so the route must carry the encoded form — a raw id there fails the page query.
 */
describe('incident deep links', () => {
  const globalId = toGlobalId('Insight', 'i-1');
  const incidentRoute = `/incidents/details?id=${globalId}`;

  it('routes an incident notification to its incident on every transport', () => {
    expect(pushRoute({ type: 'INCIDENT_DETECTED', insightId: 'i-1' })).toBe(incidentRoute);
    expect(natsRoute({ type: 'INCIDENT_DETECTED', attributes: { insightId: 'i-1' } })).toBe(incidentRoute);
    const action = resolveNotificationAction({
      meta: { notificationType: 'INCIDENT_DETECTED', insightId: 'i-1' },
    } as unknown as Notification);
    expect(action).toEqual({ label: 'Incident Details', route: incidentRoute });
  });

  it('does not double-encode an id that is already global', () => {
    expect(pushRoute({ type: 'INCIDENT_DETECTED', insightId: globalId })).toBe(incidentRoute);
  });

  // The transitions announce what someone did to the incident; the incident is still
  // the thing to open.
  it('routes every status transition to the same incident', () => {
    for (const type of ['INCIDENT_ACKNOWLEDGED', 'INCIDENT_SNOOZED', 'INCIDENT_RESOLVED']) {
      expect(pushRoute({ type, insightId: 'i-1', actor: 'Ann' }), type).toBe(incidentRoute);
      const action = resolveNotificationAction({
        meta: { notificationType: type, insightId: 'i-1', actor: 'Ann' },
      } as unknown as Notification);
      expect(action, type).toEqual({ label: 'Incident Details', route: incidentRoute });
    }
  });

  it('routes an unrecognised type by its insight id, after a ticket id', () => {
    expect(pushRoute({ type: 'INCIDENT_SHIPPED_LATER', insightId: 'i-1' })).toBe(incidentRoute);
    expect(pushRoute({ type: 'SOMETHING_ELSE', insightId: 'i-1', ticketId: 't-1' })).toBe('/tickets/dialog?id=t-1');
  });

  it('yields null without an insight id', () => {
    expect(pushRoute({ type: 'INCIDENT_DETECTED' })).toBeNull();
  });
});

/**
 * A Mingo dialog is opened in-app through the dialog-open seam, but these two resolvers
 * run in transports that cannot reach it — a push tap and an OS toast, both outside
 * React. They used to answer `null` there and dead-end on the notifications page.
 *
 * They resolve the canonical chat link, `/mingo/chat?id=`, which works whichever shell
 * the recipient runs: the Mingo-first shell shows the chat there, the classic shell
 * redirects it to the drawer's resting URL.
 *
 * The flag store is deliberately NOT mocked: unloaded is exactly the cold-start
 * state these transports fire in, and the point is that the answer does not
 * depend on it.
 */
describe('mingo dialog deep links', () => {
  it('routes an admin AI message to the canonical dialog URL', () => {
    expect(pushRoute({ type: 'ADMIN_AI_MESSAGE', dialogId: 'd-1' })).toBe('/mingo/chat?id=d-1');
    expect(natsRoute({ type: 'ADMIN_AI_MESSAGE', attributes: { dialogId: 'd-1' } })).toBe('/mingo/chat?id=d-1');
  });

  it('routes a dialog-only approval request to the dialog, and a ticket-linked one to its ticket', () => {
    expect(pushRoute({ type: 'MINGO_APPROVAL_REQUEST', dialogId: 'd-1' })).toBe('/mingo/chat?id=d-1');
    expect(pushRoute({ type: 'TICKET_APPROVAL_REQUEST', dialogId: 'd-1', ticketId: 't-1' })).toBe(
      '/tickets/dialog?id=t-1&tab=chat',
    );
  });

  it('carries the dialog id for the seam beside the route, and only for a dialog', () => {
    const mingo = resolveNotificationAction({
      meta: { notificationType: 'ADMIN_AI_MESSAGE', dialogId: 'd-1' },
    } as unknown as Notification);
    expect(mingo).toEqual({ label: 'Open Chat', route: '/mingo/chat?id=d-1', mingoDialogId: 'd-1' });
    const ticket = resolveNotificationAction({
      meta: { notificationType: 'TICKET_ASSIGNED', ticketId: 't-1' },
    } as unknown as Notification);
    expect(ticket?.mingoDialogId).toBeUndefined();
  });
});

/**
 * The `type` + `attributes` contract on a mapped row: an unfamiliar type must still reach
 * its entity — that promise is the whole point of the flat attribute map.
 */
describe('the type + attributes contract', () => {
  const notification = (meta: Record<string, unknown>, category?: string): Notification =>
    ({ id: 'n-1', title: 'x', createdAt: 0, read: false, category, meta }) as Notification;

  it('routes off the type carried on meta', () => {
    const action = resolveNotificationAction(notification({ notificationType: 'TICKET_ASSIGNED', ticketId: 't-1' }));
    expect(action?.route).toBe('/tickets/dialog?id=t-1');
  });

  it('routes both halves of the approval split by ticket linkage', () => {
    expect(
      resolveNotificationAction(notification({ notificationType: 'TICKET_APPROVAL_REQUEST', ticketId: 't-3' }))?.route,
    ).toBe('/tickets/dialog?id=t-3&tab=chat');
    expect(
      resolveNotificationAction(notification({ notificationType: 'MINGO_APPROVAL_REQUEST', dialogId: 'd-1' }))
        ?.mingoDialogId,
    ).toBe('d-1');
  });

  it('reads ids out of attributes on a NATS envelope', () => {
    const route = natsRoute({
      type: 'TICKET_STATUS_CHANGED',
      attributes: { ticketId: 't-4', newStatusLabel: 'Closed' },
      category: 'TICKETS',
    });
    expect(route).toBe('/tickets/dialog?id=t-4');
  });

  it("opens an unknown type's bare dialog only when the category says Mingo", () => {
    expect(
      resolveNotificationAction(notification({ notificationType: 'SOME_NEW_MINGO', dialogId: 'd-2' }, 'MINGO'))
        ?.mingoDialogId,
    ).toBe('d-2');
    // A CLIENT chat's dialogId: the Mingo drawer resolves admin dialogs only, so following
    // this would land on an empty chat.
    expect(
      resolveNotificationAction(notification({ notificationType: 'SOME_NEW_CLIENT', dialogId: 'd-3' }, 'TICKETS')),
    ).toBeNull();
  });
});

/**
 * The re-consent notice names no entity: on every transport it opens the tenant list, where
 * each connection re-authorizes.
 */
describe('re-consent notice', () => {
  it('routes NEW_PERMISSIONS_REQUIRED to the tenant list', () => {
    expect(pushRoute({ type: 'NEW_PERMISSIONS_REQUIRED', providers: 'MICROSOFT_365,GOOGLE_WORKSPACE' })).toBe(
      '/cloud-tenant-management',
    );
    expect(
      natsRoute({
        type: 'NEW_PERMISSIONS_REQUIRED',
        attributes: { providers: 'MICROSOFT_365' },
        category: 'GENERIC',
      }),
    ).toBe('/cloud-tenant-management');
    const action = resolveNotificationAction({
      meta: { notificationType: 'NEW_PERMISSIONS_REQUIRED', providers: 'MICROSOFT_365' },
    } as unknown as Notification);
    expect(action).toEqual({ label: 'Cloud Tenants', route: '/cloud-tenant-management' });
  });

  it('routes AUTO_TOP_UP_PAUSED to the billing page', () => {
    expect(pushRoute({ type: 'AUTO_TOP_UP_PAUSED', resumesAt: '2026-11-04T10:00:00Z' })).toBe(
      '/settings/billing-usage',
    );
    expect(
      natsRoute({
        type: 'AUTO_TOP_UP_PAUSED',
        attributes: { resumesAt: '2026-11-04T10:00:00Z' },
        category: 'GENERIC',
      }),
    ).toBe('/settings/billing-usage');
    const action = resolveNotificationAction({
      meta: { notificationType: 'AUTO_TOP_UP_PAUSED' },
    } as unknown as Notification);
    expect(action).toEqual({ label: 'Billing & Usage', route: '/settings/billing-usage' });
  });
});

const TM2_ON = { 'tenant-management': true, 'tenant-management-v2': true };
const TM2_OFF = { 'tenant-management': true, 'tenant-management-v2': false };

/**
 * The attribution notices: a group or org unit deleted in a directory opens the tenant whose rule it was; a customer
 * archived or deleted opens the one tenant its rules matched users on, or the list when there were several. They are
 * Tenant Management Phase 2's: with `tenant-management-v2` off they route as main does, as unknown types.
 */
describe('attribution notices', () => {
  beforeEach(() => useFeatureFlagsStore.setState({ flags: TM2_ON, isLoaded: true }));
  afterEach(() => useFeatureFlagsStore.getState().reset());

  const tenantPage = (id: string) => `/cloud-tenant-management/details?id=${id}`;
  const twoConnections = JSON.stringify([
    { id: 'c-1', name: 'Acme', provider: 'MICROSOFT_365', userCount: 12 },
    { id: 'c-2', name: 'Acme Google', provider: 'GOOGLE_WORKSPACE', userCount: 3 },
  ]);

  it('routes a removed rule value to its tenant on every transport', () => {
    expect(resolvePushNotificationAction({ type: 'DIRECTORY_RULE_VALUE_REMOVED', connectionId: 'c-1' })?.route).toBe(
      tenantPage('c-1'),
    );
    expect(
      resolveNatsNotificationAction({
        type: 'DIRECTORY_RULE_VALUE_REMOVED',
        attributes: { connectionId: 'c-1', valueId: 'g-1' },
        category: 'INTEGRATIONS',
      })?.route,
    ).toBe(tenantPage('c-1'));
    const action = resolveNotificationAction({
      meta: { notificationType: 'DIRECTORY_RULE_VALUE_REMOVED', connectionId: 'c-1' },
    } as unknown as Notification);
    expect(action).toEqual({ label: 'Tenant Details', route: tenantPage('c-1') });
  });

  it('routes a deactivated customer to its one tenant, or to the list for several or none', () => {
    const one = JSON.stringify([{ id: 'c-1', name: 'Acme', provider: 'MICROSOFT_365', userCount: 12 }]);
    expect(
      resolveNatsNotificationAction({ type: 'DIRECTORY_CUSTOMER_DEACTIVATED', attributes: { connections: one } })
        ?.route,
    ).toBe(tenantPage('c-1'));
    expect(
      resolveNatsNotificationAction({
        type: 'DIRECTORY_CUSTOMER_DEACTIVATED',
        attributes: { connections: twoConnections },
      })?.route,
    ).toBe('/cloud-tenant-management');
    // A push over FCM's size budget drops the list whole.
    expect(
      resolvePushNotificationAction({ type: 'DIRECTORY_CUSTOMER_DEACTIVATED', organizationId: 'o-1' })?.route,
    ).toBe('/cloud-tenant-management');
  });

  // A cold desktop or push tap resolves once, before the flags answer; an environment running phase 2 off never
  // sends these types.
  it('routes them while the flags are unanswered', () => {
    useFeatureFlagsStore.setState({ flags: {}, isLoaded: false });
    expect(pushRoute({ type: 'DIRECTORY_RULE_VALUE_REMOVED', connectionId: 'c-1' })).toBe(tenantPage('c-1'));
    expect(pushRoute({ type: 'DIRECTORY_CUSTOMER_DEACTIVATED', organizationId: 'o-1' })).toBe(
      '/cloud-tenant-management',
    );
  });

  it('resolves neither to anything on any transport while tenant-management-v2 is off', () => {
    useFeatureFlagsStore.setState({ flags: TM2_OFF, isLoaded: true });
    const one = JSON.stringify([{ id: 'c-1', name: 'Acme', provider: 'MICROSOFT_365', userCount: 12 }]);
    expect(pushRoute({ type: 'DIRECTORY_RULE_VALUE_REMOVED', connectionId: 'c-1' })).toBeNull();
    expect(
      natsRoute({
        type: 'DIRECTORY_RULE_VALUE_REMOVED',
        attributes: { connectionId: 'c-1', valueId: 'g-1' },
        category: 'INTEGRATIONS',
      }),
    ).toBeNull();
    expect(
      resolveNotificationAction({
        meta: { notificationType: 'DIRECTORY_RULE_VALUE_REMOVED', connectionId: 'c-1' },
      } as unknown as Notification),
    ).toBeNull();
    expect(natsRoute({ type: 'DIRECTORY_CUSTOMER_DEACTIVATED', attributes: { connections: one } })).toBeNull();
    expect(pushRoute({ type: 'DIRECTORY_CUSTOMER_DEACTIVATED', organizationId: 'o-1' })).toBeNull();
  });
});

/** OS update notices name a device: a click opens its OS tab, from every transport. */
describe('OS update cards', () => {
  const DEVICE_OS = '/devices/details?id=machine-1&tab=os';
  const card = (meta: Record<string, unknown>) =>
    ({ id: 'n-1', title: 'x', createdAt: 0, read: false, category: 'SOFTWARE', meta }) as Notification;

  it.each(['OS_UPDATE_INSTALL_FAILED', 'OS_UPDATE_UNSTABLE'])("%s opens the device's OS tab", type => {
    expect(resolveNotificationAction(card({ notificationType: type, deviceId: 'machine-1' }))).toEqual({
      label: 'OS Updates',
      route: DEVICE_OS,
    });
    expect(natsRoute({ type, attributes: { deviceId: 'machine-1' }, category: 'SOFTWARE' })).toBe(DEVICE_OS);
    expect(pushRoute({ type, deviceId: 'machine-1' })).toBe(DEVICE_OS);
  });

  it('opens nothing without a device id', () => {
    expect(pushRoute({ type: 'OS_UPDATE_INSTALL_FAILED' })).toBeNull();
    expect(natsRoute({ type: 'OS_UPDATE_UNSTABLE', attributes: {}, category: 'SOFTWARE' })).toBeNull();
  });
});

/**
 * The Remote Sessions recording cards: one about a recording opens it, a session that left no
 * recording opens its device's sessions, and the tenant's storage opens every device's sessions.
 */
describe('remote session recording cards', () => {
  const RECORDING = '/devices/details/remote-session?id=rec-1';
  const DEVICE_SESSIONS = '/devices/details?id=machine-1&tab=remote-sessions';
  const ids = { sessionId: 's-1', recordingId: 'rec-1', deviceId: 'machine-1', deviceName: 'DESKTOP-4F2K' };
  const card = (meta: Record<string, unknown>) =>
    ({ id: 'n-1', title: 'x', createdAt: 0, read: false, category: 'DEVICES', meta }) as Notification;

  it('opens the recording from every transport', () => {
    for (const type of [
      'RECORDING_EXPIRES_IN_7_DAYS',
      'RECORDING_ABOUT_TO_BE_DELETED',
      'KEEP_RELEASED_BY_SOMEONE_ELSE',
    ]) {
      expect(resolveNotificationAction(card({ notificationType: type, ...ids }))).toEqual({
        label: 'Open Recording',
        route: RECORDING,
      });
      expect(natsRoute({ type, attributes: ids, category: 'DEVICES' })).toBe(RECORDING);
      expect(pushRoute({ type, ...ids })).toBe(RECORDING);
    }
  });

  it("falls back to the device's sessions without a recording id, and to nothing without either", () => {
    expect(pushRoute({ type: 'RECORDING_EXPIRES_IN_7_DAYS', sessionId: 's-1', deviceId: 'machine-1' })).toBe(
      DEVICE_SESSIONS,
    );
    expect(pushRoute({ type: 'RECORDING_EXPIRES_IN_7_DAYS', sessionId: 's-1' })).toBeNull();
  });

  it("opens the device's sessions for a session that left no recording", () => {
    const failed = { type: 'RECORDING_FAILED', sessionId: 's-1', deviceId: 'machine-1' };
    expect(pushRoute(failed)).toBe(DEVICE_SESSIONS);
    expect(resolveNotificationAction(card({ notificationType: 'RECORDING_FAILED', deviceId: 'machine-1' }))).toEqual({
      label: 'Remote Sessions',
      route: DEVICE_SESSIONS,
    });
    expect(pushRoute({ type: 'RECORDING_FAILED', sessionId: 's-1' })).toBeNull();
  });

  it("opens every device's sessions for the tenant's storage", () => {
    for (const type of ['RECORDING_STORAGE_NEARLY_FULL', 'RECORDING_STORAGE_FULL']) {
      expect(natsRoute({ type, attributes: { usedBytes: '1', limitBytes: '2' }, category: 'DEVICES' })).toBe(
        '/devices/remote-sessions',
      );
    }
  });

  it('routes an unrecognised type by its recording id', () => {
    expect(pushRoute({ type: 'RECORDING_SOMETHING_NEW', recordingId: 'rec-1' })).toBe(RECORDING);
  });

  it('reads as opened once the recording it points at is on screen', () => {
    const notification = card({ notificationType: 'KEEP_RELEASED_BY_SOMEONE_ELSE', ...ids });
    expect(
      notificationTargetsLocation(notification, '/devices/details/remote-session', new URLSearchParams('id=rec-1')),
    ).toBe(true);
    expect(
      notificationTargetsLocation(notification, '/devices/details/remote-session', new URLSearchParams('id=rec-2')),
    ).toBe(false);
  });
});

/** What a Windows PC answered to a lock or a wipe: each card opens the device's MDM tab, by its `machineId`. */
describe('device lock and wipe results', () => {
  const DEVICE_MDM = '/devices/details?id=machine-1&tab=mdm';
  const MDM_RESULT_TYPES = ['DEVICE_LOCKED', 'DEVICE_WIPED', 'WIPE_FAILED'];
  const facts = { machineId: 'machine-1', deviceName: 'DESKTOP-4F2K', organizationName: 'Acme' };
  const card = (meta: Record<string, unknown>) =>
    ({ id: 'n-1', title: 'x', createdAt: 0, read: false, category: 'DEVICES', meta }) as Notification;

  it.each(MDM_RESULT_TYPES)("opens the device's MDM tab for %s from every transport", type => {
    expect(resolveNotificationAction(card({ notificationType: type, ...facts }))).toEqual({
      label: 'MDM',
      route: DEVICE_MDM,
    });
    expect(natsRoute({ type, attributes: facts, category: 'DEVICES' })).toBe(DEVICE_MDM);
    expect(pushRoute({ type, ...facts })).toBe(DEVICE_MDM);
  });

  it.each(MDM_RESULT_TYPES)('opens nothing for %s without the machine id', type => {
    expect(pushRoute({ type, deviceName: 'DESKTOP-4F2K' })).toBeNull();
    expect(pushRoute({ type, deviceId: 'machine-1' })).toBeNull();
  });

  it('reads as opened on the MDM tab of its own device only', () => {
    const notification = card({ notificationType: 'DEVICE_WIPED', ...facts });
    const on = (query: string) =>
      notificationTargetsLocation(notification, '/devices/details', new URLSearchParams(query));
    expect(on('id=machine-1&tab=mdm')).toBe(true);
    expect(on('id=machine-1&tab=overview')).toBe(false);
    expect(on('id=machine-2&tab=mdm')).toBe(false);
  });
});

/**
 * The email-to-ticket notices: the three about one mailbox open its page (`mailboxId` is the STORED id, the page takes
 * the Relay global one), held emails open Tickets on Hold and name no entity.
 */
describe('email to ticket notices', () => {
  const globalId = toGlobalId('Mailbox', 'mb-1');
  const mailboxPage = `/settings/email-to-ticket/details?id=${globalId}`;
  const MAILBOX_TYPES = ['MAILBOX_NOT_RECEIVING', 'MAILBOX_RECEIVING_AGAIN', 'MAILBOX_CANNOT_SEND'];
  const card = (meta: Record<string, string>) => ({ meta }) as unknown as Notification;

  it.each(MAILBOX_TYPES)('opens the mailbox of %s from every transport', type => {
    const facts = { mailboxId: 'mb-1', mailboxAddress: 'support@acme.test' };
    expect(pushRoute({ type, ...facts })).toBe(mailboxPage);
    expect(natsRoute({ type, attributes: facts })).toBe(mailboxPage);
    expect(resolveNotificationAction(card({ notificationType: type, ...facts }))).toEqual({
      label: 'Mailbox',
      route: mailboxPage,
    });
  });

  it('does not double-encode an id that is already global', () => {
    expect(pushRoute({ type: 'MAILBOX_NOT_RECEIVING', mailboxId: globalId })).toBe(mailboxPage);
  });

  // A desktop build released before the click carried `mailboxId`.
  it('opens the mailbox list when the mailbox is not named', () => {
    expect(resolveNatsNotificationAction({ type: 'MAILBOX_CANNOT_SEND' })).toEqual({
      label: 'Email to ticket',
      route: '/settings/email-to-ticket',
    });
  });

  it('opens Tickets on Hold for held emails', () => {
    const held = { label: 'Tickets on Hold', route: '/settings/email-to-ticket/held' };
    expect(resolvePushNotificationAction({ type: 'HELD_EMAILS_WAITING', heldCount: '3' })).toEqual(held);
    expect(resolveNatsNotificationAction({ type: 'HELD_EMAILS_WAITING' })).toEqual(held);
    expect(resolveNotificationAction(card({ notificationType: 'HELD_EMAILS_WAITING', heldCount: '3' }))).toEqual(held);
  });

  it('reads as opened on the page of its own mailbox only', () => {
    const notification = card({ notificationType: 'MAILBOX_NOT_RECEIVING', mailboxId: 'mb-1' });
    const onMailbox = (id: string) =>
      notificationTargetsLocation(notification, '/settings/email-to-ticket/details', new URLSearchParams({ id }));
    expect(onMailbox(globalId)).toBe(true);
    expect(onMailbox(toGlobalId('Mailbox', 'mb-2'))).toBe(false);
  });
});

/**
 * An announcement names no entity, so its link is the one destination a payload names.
 * Inside the app it navigates; anywhere else it opens outside the app and is never routed.
 */
describe('announcement links', () => {
  const LINK = 'https://www.flamingo.run/releases/v1-5-81?utm_source=openframe#notes';
  const OUTSIDE = { label: 'Open Link', externalUrl: LINK, readOnOpen: true };
  const announcement = (meta: Record<string, unknown>) =>
    ({
      id: 'n-1',
      title: 'x',
      createdAt: 0,
      read: false,
      category: 'GENERIC',
      meta: { notificationType: 'ANNOUNCEMENT', ...meta },
    }) as Notification;

  afterEach(() => {
    tenant.host = '';
  });

  it('opens a link outside the app from every transport', () => {
    expect(resolveNotificationAction(announcement({ link: LINK }))).toEqual(OUTSIDE);
    expect(
      resolveNatsNotificationAction({ type: 'ANNOUNCEMENT', attributes: { link: LINK }, category: 'GENERIC' }),
    ).toEqual(OUTSIDE);
    expect(resolvePushNotificationAction({ type: 'ANNOUNCEMENT', link: LINK })).toEqual(OUTSIDE);
  });

  it("navigates inside the app for a link on the tenant's own origin, and only its own", () => {
    tenant.host = 'https://acme.openframe.ai';
    expect(
      resolveNotificationAction(announcement({ link: 'https://acme.openframe.ai/devices/details?id=m-1#hardware' })),
    ).toEqual({ label: 'Open Link', route: '/devices/details?id=m-1#hardware', readOnOpen: true });
    for (const elsewhere of ['https://other.openframe.ai/devices', 'https://acme.openframe.ai:8443/devices']) {
      expect(resolvePushNotificationAction({ type: 'ANNOUNCEMENT', link: elsewhere }), elsewhere).toEqual({
        label: 'Open Link',
        externalUrl: elsewhere,
        readOnOpen: true,
      });
    }
  });

  // The router reads a path starting `//` as protocol-relative: pushed, it would take the
  // app's own window to another host. URL folds backslashes and dot segments into the path.
  it('opens a path the router would read as another host outside the app instead', () => {
    tenant.host = 'https://acme.openframe.ai';
    for (const link of [
      'https://acme.openframe.ai//evil.example/x',
      'https://acme.openframe.ai/\\evil.example/x',
      'https://acme.openframe.ai/./..//evil.example/x',
    ]) {
      const action = resolvePushNotificationAction({ type: 'ANNOUNCEMENT', link });
      expect(action?.route, link).toBeUndefined();
      expect(action?.externalUrl, link).toBe('https://acme.openframe.ai//evil.example/x');
    }
  });

  it('opens nothing for a link that is not an absolute https URL, or for no link', () => {
    for (const link of [
      'http://www.flamingo.run/',
      'javascript:alert(1)',
      'data:text/html,hi',
      '/devices',
      'not a url',
    ]) {
      expect(resolvePushNotificationAction({ type: 'ANNOUNCEMENT', link }), link).toBeNull();
      expect(resolveNotificationAction(announcement({ link })), link).toBeNull();
    }
    expect(resolveNotificationAction(announcement({}))).toBeNull();
    expect(resolvePushNotificationAction({ type: 'ANNOUNCEMENT', link: '' })).toBeNull();
  });

  it('is followed on an announcement only', () => {
    expect(pushRoute({ type: 'TICKET_ASSIGNED', ticketId: 't-1', link: LINK })).toBe('/tickets/dialog?id=t-1');
    expect(resolvePushNotificationAction({ type: 'SOMETHING_SHIPPED_LATER', link: LINK })).toBeNull();
  });

  // Its page is the backoffice's pick, not the announcement's entity: an admin already on
  // the dashboard has not read an announcement that links the dashboard. Opening it reads it.
  it('is never read by arriving at a page, even the one in the app it links', () => {
    expect(notificationTargetsLocation(announcement({ link: LINK }), '/releases/v1-5-81', new URLSearchParams())).toBe(
      false,
    );
    tenant.host = 'https://acme.openframe.ai';
    expect(
      notificationTargetsLocation(
        announcement({ link: 'https://acme.openframe.ai/devices' }),
        '/devices',
        new URLSearchParams(),
      ),
    ).toBe(false);
  });
});

/** What a tap or a click does with the action it resolved, in the app or from a shell. */
describe('followNotificationTap', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens a link outside the app, pushes nothing, and reads it', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const navigate = vi.fn();
    const markRead = vi.fn();
    followNotificationTap(
      { label: 'Open Link', externalUrl: 'https://www.flamingo.run/', readOnOpen: true },
      { navigate, markRead },
    );
    expect(open).toHaveBeenCalledWith('https://www.flamingo.run/', '_blank', 'noopener,noreferrer');
    expect(navigate).not.toHaveBeenCalled();
    expect(markRead).toHaveBeenCalledTimes(1);
  });

  it('follows a link that opens OpenFrame in the app, never in a browser over it', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const markRead = vi.fn();
    const externalUrl = 'https://hub.openframe.ai/open/devices/details?id=d-1';
    followNotificationTap({ label: 'Open Link', externalUrl, readOnOpen: true }, { navigate: vi.fn(), markRead });
    expect(useAppLinksStore.getState().clicked).toMatchObject({ address: '/devices/details?id=d-1' });
    expect(open).not.toHaveBeenCalled();
    expect(markRead).toHaveBeenCalledTimes(1);
    useAppLinksStore.getState().setClicked(null);
  });

  it('pushes a route, and the notifications page when there is nothing to open', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const navigate = vi.fn();
    const markRead = vi.fn();
    followNotificationTap({ label: 'Ticket Details', route: '/tickets/dialog?id=t-1' }, { navigate, markRead });
    followNotificationTap(null, { navigate, markRead });
    expect(navigate.mock.calls).toEqual([['/tickets/dialog?id=t-1'], ['/notifications']]);
    expect(open).not.toHaveBeenCalled();
    // A route is read where it lands; nothing to open is nothing read.
    expect(markRead).not.toHaveBeenCalled();
  });

  it("reads an announcement's page in the app, which no arrival reads", () => {
    const navigate = vi.fn();
    const markRead = vi.fn();
    followNotificationTap({ label: 'Open Link', route: '/devices', readOnOpen: true }, { navigate, markRead });
    expect(navigate.mock.calls).toEqual([['/devices']]);
    expect(markRead).toHaveBeenCalledTimes(1);
  });
});

/** The live bridge's read of a NATS envelope's id, the order the desktop's click payload follows too. */
describe('natsNotificationRawId', () => {
  it("prefers notificationId and falls back to the NATS message's id", () => {
    expect(natsNotificationRawId({ notificationId: 'n-1', id: 'i-1' })).toBe('n-1');
    for (const notificationId of [undefined, null, '']) {
      expect(natsNotificationRawId({ notificationId, id: 'i-1' }), String(notificationId)).toBe('i-1');
    }
    expect(natsNotificationRawId({ title: 'Hi' })).toBeNull();
    expect(natsNotificationRawId(undefined)).toBeNull();
  });
});

/** The id a shell's tap names, before it is encoded into a Relay id and read. */
describe('tappedNotificationId', () => {
  it('reads the top-level notificationId of the push data or the desktop click', () => {
    expect(tappedNotificationId({ notificationId: '6729a1f0c3b4d5e6f7a8b912', type: 'ANNOUNCEMENT' })).toBe(
      '6729a1f0c3b4d5e6f7a8b912',
    );
    expect(tappedNotificationId({ notificationId: '0a2a0b3c-9d1e-4f5a-8b7c-6d5e4f3a2b1c' })).toBe(
      '0a2a0b3c-9d1e-4f5a-8b7c-6d5e4f3a2b1c',
    );
  });

  // A forged desktop click can name anything, and `btoa` throws outside Latin-1.
  it('names nothing for a missing value, or one not shaped like an id', () => {
    for (const payload of [
      undefined,
      'not an object',
      {},
      { notificationId: '' },
      { notificationId: 7 },
      { notificationId: 'д' },
      { notificationId: 'a/b' },
      { notificationId: 'x'.repeat(65) },
    ]) {
      expect(tappedNotificationId(payload), JSON.stringify(payload)).toBeNull();
    }
  });
});

/**
 * The desktop forwards a click narrowed to what this mapping reads (`click_payload` in
 * `src-tauri/src/notifications.rs`), and its tests read the same cases. Every field the
 * mapping routes on is in some case and must come through the projection unchanged, so a
 * field added here fails until the shell keeps it there.
 */
describe.each([
  ['off', TM2_OFF],
  ['on', TM2_ON],
])('the desktop click payload, tenant-management-v2 %s', (_, flags) => {
  beforeEach(() => useFeatureFlagsStore.setState({ flags, isLoaded: true }));
  afterEach(() => useFeatureFlagsStore.getState().reset());

  type Click = {
    type?: string;
    category?: string;
    notificationId?: string | null;
    id?: string;
    attributes?: Record<string, string>;
  };
  const { cases } = JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../../../../../desktop/src-tauri/src/notification-click.json'), 'utf8'),
  ) as { cases: { name: string; envelope: Click; click: Click | null }[] };

  it.each(cases)('$name: resolves to the action its envelope resolves to', ({ envelope, click }) => {
    expect(resolveNatsNotificationAction(click)).toEqual(resolveNatsNotificationAction(envelope));
  });

  it.each(cases)('$name: keeps every field the mapping routes on', ({ envelope, click }) => {
    expect(click?.type).toBe(envelope.type);
    expect(click?.category).toBe(envelope.category);
    for (const field of NOTIFICATION_ACTION_FIELDS) {
      expect(click?.attributes?.[field], field).toBe(envelope.attributes?.[field]);
    }
  });

  // The shell's rule, which is wider than the webview's: a non-announcement or a non-https
  // link carries an id the webview never reads, at no cost but a few bytes of toast.
  it.each(cases)('$name: names the notification on a click with a link, and on no other', ({ envelope, click }) => {
    const named = click?.attributes?.link === undefined ? undefined : natsNotificationRawId(envelope);
    expect(click?.notificationId).toBe(named);
  });

  const readOnOpen = cases.filter(({ envelope }) => resolveNatsNotificationAction(envelope)?.readOnOpen);

  it.each(readOnOpen)('$name: names what opening it reads', ({ envelope, click }) => {
    expect(tappedNotificationId(click)).toBe(natsNotificationRawId(envelope));
  });

  it('has a case for every field the mapping routes on, and for a click opening reads', () => {
    const carried = new Set(cases.flatMap(({ envelope }) => Object.keys(envelope.attributes ?? {})));
    for (const field of NOTIFICATION_ACTION_FIELDS) expect(carried, field).toContain(field);
    expect(readOnOpen.length).toBeGreaterThan(0);
  });
});
