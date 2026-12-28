// Email Customer on a grouped incident (CU-17tkuw6fwgt), over saas-api: where an email can leave from and go to, the
// draft written from the saved Mingo summary, and the send, which only queues the email. Imperative reads behind
// react-query rather than suspending ones: the dialog draws From and To while the draft is still being written, and
// fills each part as its answer comes.

import { fetchQuery, graphql } from 'react-relay';
import type { customerEmailApiDraftQuery as DraftQueryType } from '@/__generated__/customerEmailApiDraftQuery.graphql';
import type { customerEmailApiOptionsQuery as OptionsQueryType } from '@/__generated__/customerEmailApiOptionsQuery.graphql';
import type { customerEmailApiSendMutation as SendMutationType } from '@/__generated__/customerEmailApiSendMutation.graphql';
import { getRelayEnvironment } from '@/lib/relay';
import { commitMutationPromise } from '@/lib/relay/commit-mutation';

const customerEmailApiOptionsQuery = graphql`
  query customerEmailApiOptionsQuery($organizationId: ID!) {
    outboundEmailOptions(organizationId: $organizationId) {
      available
      unavailableReason
      mailboxes {
        mailbox {
          id
          supportAddress
          defaultOrganization {
            name
          }
        }
        canSend
        suggested
        customerOwn
      }
      recipients {
        address
        name
        title
        suggested
      }
    }
  }
`;

const customerEmailApiDraftQuery = graphql`
  query customerEmailApiDraftQuery($id: ID!) {
    incidentCustomerEmailDraft(id: $id) {
      subject
      text
    }
  }
`;

const customerEmailApiSendMutation = graphql`
  mutation customerEmailApiSendMutation($input: SendIncidentCustomerEmailInput!) {
    sendIncidentCustomerEmail(input: $input) {
      emailId
    }
  }
`;

/** A connected mailbox, in the order the server gives (those that can send first). */
export interface CustomerEmailMailbox {
  /** The opaque `Mailbox.id` the send takes. */
  id: string;
  address: string;
  /** False: listed greyed. */
  canSend: boolean;
  suggested: boolean;
  /** The name of the mailbox's Default Customer when it is not the customer the email goes to, else null. */
  otherCustomer: string | null;
}

/** One address of one of the customer's contacts. */
export interface CustomerEmailRecipient {
  address: string;
  name: string | null;
  title: string | null;
  suggested: boolean;
}

export interface CustomerEmailOptions {
  available: boolean;
  /** `OutboundEmailUnavailableReason`, or a reason this build does not know yet; null when available. */
  unavailableReason: string | null;
  mailboxes: CustomerEmailMailbox[];
  recipients: CustomerEmailRecipient[];
}

export interface CustomerEmailDraft {
  subject: string;
  text: string;
}

/** `id`: the opaque `InsightGroup.id`; `mailboxId` only when more than one mailbox can send. */
export type SendCustomerEmailInput = SendMutationType['variables']['input'];

/** `organizationId`: the raw `Organization.organizationId` the incident carries. */
export async function fetchCustomerEmailOptions(organizationId: string): Promise<CustomerEmailOptions> {
  const data = await fetchQuery<OptionsQueryType>(getRelayEnvironment(), customerEmailApiOptionsQuery, {
    organizationId,
  }).toPromise();
  if (!data) throw new Error('No email options came back.');
  const { available, unavailableReason, mailboxes, recipients } = data.outboundEmailOptions;
  return {
    available,
    unavailableReason: unavailableReason ?? null,
    mailboxes: mailboxes.map(({ mailbox, canSend, suggested, customerOwn }) => ({
      id: mailbox.id,
      address: mailbox.supportAddress,
      canSend,
      suggested,
      otherCustomer: customerOwn ? null : (mailbox.defaultOrganization?.name ?? null),
    })),
    recipients: recipients.map(({ address, name, title, suggested }) => ({
      address,
      name: name ?? null,
      title: title ?? null,
      suggested,
    })),
  };
}

/** `groupId`: the opaque `InsightGroup.id`. Costs no AI tokens: it is read from the saved summary. */
export async function fetchCustomerEmailDraft(groupId: string): Promise<CustomerEmailDraft> {
  const data = await fetchQuery<DraftQueryType>(getRelayEnvironment(), customerEmailApiDraftQuery, {
    id: groupId,
  }).toPromise();
  if (!data) throw new Error('No draft came back.');
  const { subject, text } = data.incidentCustomerEmailDraft;
  return { subject, text };
}

/** Queues the email and answers its `emailId`; how it ended is recorded in the incident's history later. */
export async function sendCustomerEmail(input: SendCustomerEmailInput): Promise<{ emailId: string }> {
  const response = await commitMutationPromise<SendMutationType>(customerEmailApiSendMutation, { input });
  return { emailId: response.sendIncidentCustomerEmail.emailId };
}
