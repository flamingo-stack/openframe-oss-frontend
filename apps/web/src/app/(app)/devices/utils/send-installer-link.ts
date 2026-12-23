// Send to Client's email (CU-17tkuw6h9rz): the ai-agent sends an installer link from one of the MSP's own Email to
// Ticket mailboxes and answers how it ended. Raw POST, as every `/chat/graphql` call.

import { API_ENDPOINTS } from '@/app/(app)/tickets/constants';
import type { GraphQlResponse } from '@/app/(app)/tickets/utils/graphql';
import { graphqlErrorCode } from '@/app/components/shared/stale-cursor-boundary';
import { apiClient, type ApiResponse } from '@/lib/api-client';

const SEND_INSTALLER_LINK_MUTATION = `
  mutation SendInstallerLink($input: SendInstallerLinkInput!) {
    sendInstallerLink(input: $input) {
      delivery {
        state
        failureReason
      }
      userErrors {
        code
        message
        field
      }
    }
  }
`;

interface SendInstallerLinkInput {
  /** As `POST /api/installer/links` returned it. */
  link: string;
  /** Any address, not only a contact of the customer. */
  to: string;
  /** The opaque `Mailbox.id`. */
  mailboxId: string;
}

interface SendInstallerLinkPayload {
  /** Null when the email was refused (`userErrors`). `failureReason` is a sentence to show, null when SENT. */
  delivery: { state: 'SENT' | 'FAILED' | 'UNCONFIRMED'; failureReason: string | null } | null;
  userErrors: { code?: string | null; message: string; field?: string[] | null }[];
}

type SendInstallerLinkResponse = GraphQlResponse<{ sendInstallerLink: SendInstallerLinkPayload | null }>;

/** How a send ended. `reason` is a sentence to show. */
type InstallerLinkEmailOutcome =
  | { state: 'SENT' }
  /** `problem`: what the dialog has to change before the next try, null when there is nothing. */
  | { state: 'NOT_SENT'; reason: string; problem: InstallerLinkEmailProblem | null }
  /** The email may have left: sending again can send it twice. */
  | { state: 'UNCONFIRMED'; reason: string };

/** `address`: not a valid one. `mailbox`: it is gone or cannot send. `link`: revoked, or its customer was deleted. */
type InstallerLinkEmailProblem = 'address' | 'mailbox' | 'link';

const NOT_SENT = 'The email could not be sent. Try again.';
const NOT_CONFIRMED = 'The server did not confirm it. Check with the client before sending it again.';

const MAILBOX_REFUSALS: ReadonlySet<string> = new Set([
  'EMAIL_REPLY_NOT_AVAILABLE',
  'EMAIL_REPLY_NO_MAILBOX',
  'EMAIL_REPLY_MAILBOX_NOT_ALLOWED',
]);

/**
 * The top-level errors the ai-agent answers before it runs the mutation. `ValidationError` is graphql-java's
 * classification for a mutation its schema does not have.
 */
const REFUSED_BEFORE_SENDING: ReadonlySet<string> = new Set(['FORBIDDEN', 'INVALID_ID', 'ValidationError']);

function problemOf({ code, field }: SendInstallerLinkPayload['userErrors'][number]): InstallerLinkEmailProblem | null {
  if (field?.includes('to')) return 'address';
  if (code === 'INSTALLER_LINK_NOT_FOUND') return 'link';
  return code && MAILBOX_REFUSALS.has(code) ? 'mailbox' : null;
}

/**
 * Whether a send that answered no payload is known to have sent nothing: it was refused before the mutation ran. An
 * error without a code is no proof, nor is a 408: the federation router answers so for a send it lost track of.
 */
function neverRan({ ok, status, data }: ApiResponse<SendInstallerLinkResponse>): boolean {
  if (!ok && status >= 400 && status < 500 && status !== 408) return true;
  return REFUSED_BEFORE_SENDING.has(graphqlErrorCode(data?.errors?.[0]) ?? '');
}

/**
 * Emails the link, one email per call. Only a refusal the server gives before sending (`userErrors`, or a request that
 * never reached the mutation) and a FAILED delivery say the email was not sent. Anything else, no answer included, may
 * have come after it left.
 */
export async function sendInstallerLink(input: SendInstallerLinkInput): Promise<InstallerLinkEmailOutcome> {
  const response = await apiClient.post<SendInstallerLinkResponse>(API_ENDPOINTS.GRAPHQL, {
    query: SEND_INSTALLER_LINK_MUTATION,
    variables: { input },
  });
  const payload = response.data?.data?.sendInstallerLink;
  const refusal = payload?.userErrors[0];
  if (refusal) return { state: 'NOT_SENT', reason: refusal.message, problem: problemOf(refusal) };

  const delivery = payload?.delivery;
  if (delivery?.state === 'SENT') return { state: 'SENT' };
  if (delivery?.state === 'FAILED') {
    return { state: 'NOT_SENT', reason: delivery.failureReason ?? NOT_SENT, problem: null };
  }
  if (!delivery && neverRan(response)) {
    const reason = response.data?.errors?.[0]?.message || response.error || NOT_SENT;
    return { state: 'NOT_SENT', reason, problem: null };
  }
  return { state: 'UNCONFIRMED', reason: delivery?.failureReason ?? NOT_CONFIRMED };
}
