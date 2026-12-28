'use client';

import { Button, ModalV2Title } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql, useFragment, useMutation } from 'react-relay';
import type { changeAccessModal_user$key } from '@/__generated__/changeAccessModal_user.graphql';
import type { changeAccessModalMutation } from '@/__generated__/changeAccessModalMutation.graphql';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { useOpeningKey } from '@/app/components/shared/use-opening-key';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { useCustomerScopeGate } from '@/app/hooks/use-permission-gate';
import { toUserSummary } from '@/graphql/users/user-summary-fields';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { toCustomerOption, useGrantableAccess } from '../../hooks/use-grantable-access';
import { type AccessChoice, accessInput, accessOffer, sameChoice, withdrawnAccess } from '../../utils/access-offer';
import { GrantableAccessFields } from '../grantable-access-fields';
import { memberCustomersHelp, memberRoleHelp } from './member-access-help';
import { userAccess } from './person-access';
import { useAccessActionLabel } from './user-action-requirements';

const changeAccessModalFragment = graphql`
  fragment changeAccessModal_user on User {
    id
    role {
      id
      name
      description
      locked
    }
    customers {
      all
      items {
        id
        name
      }
    }
    ...userSummaryFields_user
  }
`;

const changeAccessModalMutationNode = graphql`
  mutation changeAccessModalMutation($input: SetUserAccessInput!) {
    setUserAccess(input: $input) {
      # Everything a change moves on the person's record: every list and page reads it from there.
      user {
        id
        roles
        ...changeAccessModal_user
        ...personAccess_user
        ...userActionRequirements_user
      }
    }
  }
`;

interface ChangeAccessModalProps {
  user: changeAccessModal_user$key;
  isOpen: boolean;
  onClose: () => void;
}

/** Gives another person a role and customers. One form for each opening. */
export function ChangeAccessModal(props: ChangeAccessModalProps) {
  const openingKey = useOpeningKey(props.isOpen);
  return openingKey > 0 ? <ChangeAccessForm key={openingKey} {...props} /> : null;
}

/**
 * It starts from what the person has, and is saved only once that changes. What may be given is asked at each opening
 * and again after a refusal: what was picked then stays, marked.
 */
function ChangeAccessForm({ user, isOpen, onClose }: ChangeAccessModalProps) {
  const { toast } = useToast();
  const data = useFragment(changeAccessModalFragment, user);
  const { name, email } = toUserSummary(data);
  const scopeOn = useCustomerScopeGate() === 'on';
  const viewer = useCustomerLimit();
  const title = useAccessActionLabel();
  const grantable = useGrantableAccess(true, 'network-only');
  const offer = grantable.access ? accessOffer(grantable.access, scopeOn) : null;
  const [current] = useState<AccessChoice>(() => ({
    role: data.role ?? null,
    customers: data.customers?.all === false ? data.customers.items.map(toCustomerOption) : null,
  }));
  const [choice, setChoice] = useState(current);
  const [commit, isInFlight] = useMutation<changeAccessModalMutation>(changeAccessModalMutationNode);

  const problems = offer ? withdrawnAccess(choice, offer) : {};
  const { role } = choice;
  const canSave = !problems.role && !problems.customers && !sameChoice(choice, current);

  const save = () => {
    if (!offer || !role || !canSave) return;
    commit({
      variables: { input: { userId: data.id, ...accessInput(role, choice, offer) } },
      onCompleted: ({ setUserAccess }) => {
        const given = userAccess(setUserAccess.user, viewer);
        const access = given && (offer.picksCustomers ? `${given.role} · ${given.customers}` : given.role);
        toast({ title: 'Access changed', description: access ? `${name}: ${access}` : name, variant: 'success' });
        markListChanged('users');
        onClose();
      },
      onError: error => {
        toast({
          title: 'Access not changed',
          description: getRelayErrorMessage(error, 'Failed to change the access'),
          variant: 'destructive',
        });
        // The person's access, or what may be given, is not what the page read.
        void grantable.refetch();
        markListChanged('users');
      },
    });
  };

  return (
    <SimpleModal
      isOpen={isOpen}
      onClose={onClose}
      className="max-w-2xl"
      header={
        <>
          <ModalV2Title>{title}</ModalV2Title>
          <p className="mt-1 break-words text-ods-text-secondary text-h6">
            {email && email !== name ? `${name} · ${email}` : name}
          </p>
        </>
      }
      contentClassName="flex flex-col gap-[var(--spacing-system-l)]"
      footer={
        <>
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={isInFlight}>
            Cancel
          </Button>
          <Button
            className="flex-1"
            onClick={save}
            disabled={!offer || !role || !canSave || isInFlight}
            loading={isInFlight}
          >
            Save
          </Button>
        </>
      }
    >
      <GrantableAccessFields
        choice={choice}
        onChange={change => setChoice(picked => ({ ...picked, ...change }))}
        offer={offer}
        read={grantable}
        errors={problems}
        disabled={isInFlight}
        roleHelp={memberRoleHelp(choice, offer, current.customers !== null)}
        customersHelp={memberCustomersHelp(choice)}
      />
      <div className="flex flex-col gap-[var(--spacing-system-xs)] text-ods-text-secondary text-h6">
        <p>The change applies right away. Their open sessions end, so they may have to sign in again.</p>
        <p>
          Their API keys that allow more than the new access are disabled. Giving the access back does not enable them.
        </p>
      </div>
    </SimpleModal>
  );
}
