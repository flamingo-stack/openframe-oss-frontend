/**
 * What an action is resolved from besides `type` and `category`: the entity ids, and an
 * announcement's link, read from `attributes` (or the flat push keys). A shell that forwards
 * a notification's click has to keep every one: the desktop's `click_payload`, held to this
 * list by the cases in `apps/desktop/src-tauri/src/notification-click.json`.
 */
export const NOTIFICATION_ACTION_FIELDS = [
  'ticketId',
  'dialogId',
  'insightId',
  'recordingId',
  'deviceId',
  'machineId',
  'link',
  'connectionId',
  'mailboxId',
  'destination',
  'organizationId',
] as const;

export type NotificationFacts = Record<(typeof NOTIFICATION_ACTION_FIELDS)[number], string | null> & {
  /**
   * A deactivated customer's tenants, a JSON list read by `readConnectionIds`. Not in the list above: it has no fixed
   * size, and a Windows toast past its size cap is dropped, so no shell carries it. Without it the click opens the
   * tenant list, as a push that dropped it does.
   */
  connections: string | null;
};

export const readFacts = (read: (key: keyof NotificationFacts) => string | null): NotificationFacts => ({
  ticketId: read('ticketId'),
  dialogId: read('dialogId'),
  insightId: read('insightId'),
  recordingId: read('recordingId'),
  deviceId: read('deviceId'),
  machineId: read('machineId'),
  link: read('link'),
  connectionId: read('connectionId'),
  mailboxId: read('mailboxId'),
  destination: read('destination'),
  organizationId: read('organizationId'),
  connections: read('connections'),
});
