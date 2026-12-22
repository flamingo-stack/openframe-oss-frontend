/** A ticket's counterpart in the PSA. */
export interface TicketExternalRef {
  system: string;
  externalId: string;
  /** Null when the integration stored only the number. */
  url: string | null;
}
