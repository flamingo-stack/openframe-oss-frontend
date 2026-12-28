'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql, readInlineData, useMutation } from 'react-relay';
import type { mailboxErrors_userError$key } from '@/__generated__/mailboxErrors_userError.graphql';
import type { useHeldEmailActionsDiscardMutation as DiscardMutationType } from '@/__generated__/useHeldEmailActionsDiscardMutation.graphql';
import { API_ENDPOINTS } from '@/app/(app)/tickets/constants';
import { extractGraphQlData, type GraphQlResponse } from '@/app/(app)/tickets/utils/graphql';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { heldEmailErrorMessage, HELD_EMAIL_GONE_CODES } from '../../utils/held-email-presentation';
import { mailboxErrorsUserErrorFragment } from '../../utils/mailbox-errors';
import { readReleasedTicket, releasedToast } from './released-ticket';

// Discard is the api's (`openframe-saas-api`), release the ai-agent's (`/chat/graphql`, which creates the ticket;
// contract part D): the release stays a raw POST, as every `/chat/graphql` call does.
const discardMutation = graphql`
  mutation useHeldEmailActionsDiscardMutation($input: DiscardHeldEmailInput!) {
    discardHeldEmail(input: $input) {
      heldEmail {
        id
        state
      }
      userErrors {
        ...mailboxErrors_userError
      }
    }
  }
`;

const RELEASE_HELD_EMAIL_MUTATION = `
  mutation ReleaseHeldEmail($input: ReleaseHeldEmailInput!) {
    releaseHeldEmail(input: $input) {
      heldEmail { id }
      userErrors { code message field }
    }
  }
`;

interface ReleasePayload {
  releaseHeldEmail: {
    heldEmail: { id: string } | null;
    userErrors: { code?: string | null; message: string; field?: string[] | null }[];
  };
}

export interface ReleaseInput {
  heldEmailId: string;
  /** The customer the ticket goes to. */
  organizationId: string;
  /** The directory account to record as the requester; none: the sender's address stands in. */
  requesterAccountId: string | null;
}

/** A refused action: its sentence, and whether the row is gone from the queue (someone else resolved it, or it expired). */
export interface HeldEmailActionError {
  message: string;
  gone: boolean;
}

/**
 * Discard and Create Ticket of a held email. Either one, done or refused because the row is gone, marks the queue
 * changed: every Tickets on Hold table and the waiting-for-review notice read again.
 */
export function useHeldEmailActions() {
  const { toast } = useToast();
  const [commitDiscard, discarding] = useMutation<DiscardMutationType>(discardMutation);
  const [releasing, setReleasing] = useState(false);

  const fail = (error: HeldEmailActionError, title: string) => {
    if (error.gone) markListChanged('heldEmails');
    toast({ title, description: error.message, variant: 'destructive' });
  };

  const discard = (heldEmailId: string): Promise<boolean> =>
    new Promise(resolve => {
      commitDiscard({
        variables: { input: { heldEmailId } },
        onCompleted: ({ discardHeldEmail: { userErrors } }) => {
          const [refusal] = userErrors;
          if (refusal) {
            const { code, message } = readInlineData<mailboxErrors_userError$key>(
              mailboxErrorsUserErrorFragment,
              refusal,
            );
            fail(
              { message: heldEmailErrorMessage({ code, message }), gone: HELD_EMAIL_GONE_CODES.includes(code) },
              "Couldn't discard the email",
            );
            resolve(false);
            return;
          }
          markListChanged('heldEmails');
          toast({ title: 'Email discarded', description: 'It will not become a ticket.', variant: 'success' });
          resolve(true);
        },
        onError: error => {
          fail({ message: getErrorMessage(error), gone: false }, "Couldn't discard the email");
          resolve(false);
        },
      });
    });

  /**
   * The release. A row that is gone is toasted (the dialog closes on it); any other refusal or failure comes back for
   * the dialog to show beside its fields, where the technician can pick again.
   */
  const release = async (input: ReleaseInput): Promise<HeldEmailActionError | null> => {
    setReleasing(true);
    try {
      const response = await apiClient.post<GraphQlResponse<ReleasePayload>>(API_ENDPOINTS.GRAPHQL, {
        query: RELEASE_HELD_EMAIL_MUTATION,
        variables: { input },
      });
      const [refusal] = extractGraphQlData(response).releaseHeldEmail.userErrors;
      if (refusal) {
        const error = {
          message: heldEmailErrorMessage(refusal),
          gone: HELD_EMAIL_GONE_CODES.includes(refusal.code ?? ''),
        };
        if (error.gone) fail(error, "Couldn't create the ticket");
        return error;
      }
      markListChanged('heldEmails');
      // A held email of a thread that already has a ticket joins that ticket instead of starting one: the toast says
      // which happened, and names the ticket.
      toast({ ...releasedToast(await readReleasedTicket(input.heldEmailId)), variant: 'success' });
      return null;
    } catch (error) {
      return { message: getErrorMessage(error), gone: false };
    } finally {
      setReleasing(false);
    }
  };

  return { discard, release, discarding, releasing };
}
