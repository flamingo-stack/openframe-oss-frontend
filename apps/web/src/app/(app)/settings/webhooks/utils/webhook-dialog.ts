import type { WebhookRow } from './webhook-row';

/** What the dialogs need of the workspace's delivery settings (the effective values). */
export interface DeliveryFacts {
  /** Off: every event of the workspace waits. */
  enabled: boolean;
  timeoutSeconds: number | undefined;
  autoDisableAfterSeconds: number | undefined;
}

/** A signing secret an answer has just brought: in the page's state only, never kept in the store. */
export interface IssuedSecret {
  title: string;
  webhookName: string;
  secret: string;
  /** What happens to the secret before it; absent for a new webhook. */
  note?: string;
}

/** What a signing secret is for, under every dialog that shows one. */
export const SECRET_USE_NOTE = 'Use it to check that a request really comes from OpenFrame.';

/** The one dialog the Webhooks page has open. Mounted only while open, so every opening starts fresh. */
export type WebhookDialog =
  | { kind: 'add' }
  | { kind: 'edit'; webhook: WebhookRow; delivery: DeliveryFacts }
  | { kind: 'test'; webhook: WebhookRow; delivery: DeliveryFacts }
  | { kind: 'secret'; webhook: WebhookRow }
  | { kind: 'regenerate'; webhook: WebhookRow }
  | { kind: 'issued'; issued: IssuedSecret }
  | { kind: 'disable'; webhook: WebhookRow }
  | { kind: 'delete'; webhook: WebhookRow };
