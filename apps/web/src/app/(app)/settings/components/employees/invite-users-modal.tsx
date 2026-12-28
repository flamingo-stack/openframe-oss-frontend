'use client';
'use no memo';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { graphql, useMutation } from 'react-relay';
import type { inviteUsersModalMutation } from '@/__generated__/inviteUsersModalMutation.graphql';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { useOpeningKey } from '@/app/components/shared/use-opening-key';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { useCustomerScopeGate } from '@/app/hooks/use-permission-gate';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { pluralize } from '@/lib/pluralize';
import { useDefaultAccess } from '../../hooks/use-default-access';
import { useGrantableAccess } from '../../hooks/use-grantable-access';
import { accessInput, accessOffer, withdrawnAccess } from '../../utils/access-offer';
import { mayGive, newPeopleAccess } from '../../utils/default-access';
import { GrantableAccessFields } from '../grantable-access-fields';
import { InviteEmailsField } from './invite-emails-field';
import { EMPTY_INVITE, inviteSchema, type InviteValues } from './invite-form';
import { describeInviteRefusals, refusedEmails } from './invite-refusals';
import { memberCustomersHelp, memberRoleHelp } from './member-access-help';
import { invitationAccess } from './person-access';

const inviteUsersModalMutationNode = graphql`
  mutation inviteUsersModalMutation($input: InviteUsersInput!) {
    inviteUsers(input: $input) {
      invitationEdges {
        node {
          id
          ...personAccess_invitation
        }
      }
      userErrors {
        field
        message
      }
    }
  }
`;

interface InviteUsersModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** At least one invitation went out: the page shows them. */
  onInvited: () => void;
}

/** Add Users with roles on: everyone invited at once gets one role and one set of customers. One form for each opening. */
export function InviteUsersModal(props: InviteUsersModalProps) {
  const openingKey = useOpeningKey(props.isOpen);
  return openingKey > 0 ? <InviteUsersForm key={openingKey} {...props} /> : null;
}

/**
 * The role starts at the workspace's default for new people, which the invitation then does not name: the backend gives
 * what the default is when it is sent. It cannot be picked by a person who may not give that much.
 */
function InviteUsersForm({ isOpen, onClose, onInvited }: InviteUsersModalProps) {
  const { toast } = useToast();
  const scopeOn = useCustomerScopeGate() === 'on';
  const viewer = useCustomerLimit();
  const grantable = useGrantableAccess(true, 'network-only');
  const { defaultAccess, ...defaultRead } = useDefaultAccess();
  const offer = grantable.access ? accessOffer(grantable.access, scopeOn) : null;
  const newPeople = defaultAccess ? newPeopleAccess(defaultAccess) : undefined;
  const isDefaultRefused = Boolean(newPeople && grantable.access && !mayGive(newPeople, grantable.access));

  const form = useForm<InviteValues>({ resolver: zodResolver(inviteSchema), defaultValues: EMPTY_INVITE });
  const [rows, role, customers] = form.watch(['rows', 'role', 'customers']);
  const [commit, isInFlight] = useMutation<inviteUsersModalMutation>(inviteUsersModalMutationNode);

  const choice = { role, customers };
  const problems = offer ? withdrawnAccess(choice, offer) : {};
  const isReading = grantable.isLoading || defaultRead.isLoading;
  const hasAccess = role ? offer !== null && !problems.role && !problems.customers : !isDefaultRefused;
  const canSend = !isReading && !isInFlight && hasAccess && rows.some(({ email }) => email.trim() !== '');
  const defaultHelp =
    isDefaultRefused && newPeople ? `You cannot give the default (${newPeople.words}): pick a role.` : '';

  const send = form.handleSubmit(values => {
    const emails = values.rows.map(({ email }) => email).filter(Boolean);
    if (emails.length === 0) return;
    commit({
      variables: {
        input: { emails, ...(values.role && offer && { access: accessInput(values.role, values, offer) }) },
      },
      onCompleted: ({ inviteUsers: { invitationEdges, userErrors } }) => {
        // A partial failure still sent the rest, so the invitations list reads its page again either way.
        markListChanged('invitations');
        const [sent] = invitationEdges;
        if (sent) onInvited();
        const refused = describeInviteRefusals(emails, userErrors);
        if (!refused) {
          // The role is the server's to name: the default may have changed while the form was open.
          const given = sent && ` as ${invitationAccess(sent.node, viewer).role}`;
          toast({
            title: 'Invites sent',
            description: `${pluralize(emails.length, 'user')} invited${given ?? ''}`,
            variant: 'success',
          });
          onClose();
          return;
        }
        // The sent ones leave the form, so sending again does not invite them a second time.
        const kept = refusedEmails(emails, userErrors);
        if (kept.length > 0) {
          form.setValue(
            'rows',
            kept.map(({ email }) => ({ email })),
          );
          kept.forEach(({ message }, index) => {
            form.setError(`rows.${index}.email`, { type: 'server', message });
          });
        }
        toast({
          title: sent ? `${invitationEdges.length} of ${emails.length} invites sent` : 'Invite failed',
          description: refused,
          variant: 'destructive',
        });
      },
      onError: error => {
        toast({
          title: 'Invite failed',
          description: getRelayErrorMessage(error, 'Failed to send invites'),
          variant: 'destructive',
        });
        // What may be given, or the default, is not what the form read: what was picked stays, marked.
        void grantable.refetch();
        void defaultRead.refetch();
      },
    });
  });

  return (
    <SimpleModal
      isOpen={isOpen}
      onClose={onClose}
      className="max-w-2xl"
      title="Add Employees"
      contentClassName="flex flex-col gap-[var(--spacing-system-l)]"
      footer={
        <>
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={isInFlight}>
            Cancel
          </Button>
          <Button className="flex-1" onClick={() => void send()} disabled={!canSend} loading={isInFlight}>
            Send Invites
          </Button>
        </>
      }
    >
      <p className="text-ods-text-primary text-h4">
        Enter the emails of the users you want to add to the system, we will send them invitations to register.
      </p>
      <InviteEmailsField form={form} disabled={isInFlight} />
      <GrantableAccessFields
        choice={choice}
        onChange={change => {
          if (change.role !== undefined) form.setValue('role', change.role);
          if (change.customers !== undefined) form.setValue('customers', change.customers);
        }}
        offer={offer}
        read={{ ...grantable, isLoading: isReading }}
        errors={problems}
        disabled={isInFlight}
        noRole={{
          label: newPeople ? `Default for new people (${newPeople.words})` : 'Default for new people',
          disabled: isDefaultRefused,
        }}
        roleHelp={(!role && offer?.roles.length && defaultHelp) || memberRoleHelp(choice, offer)}
        customersHelp={memberCustomersHelp(choice)}
      />
    </SimpleModal>
  );
}
