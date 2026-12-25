'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql, useLazyLoadQuery, useMutation } from 'react-relay';
import type { defaultAccessCardMutation } from '@/__generated__/defaultAccessCardMutation.graphql';
import type {
  defaultAccessCardQuery,
  defaultAccessCardQuery$data,
} from '@/__generated__/defaultAccessCardQuery.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { useCustomerScopeGate, usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { AccessPreset } from '@/generated/schema-enums';
import { knownValue } from '@/lib/exhaustive-map';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { useGrantableAccess } from '../../hooks/use-grantable-access';
import { ACCESS_PRESETS, mayGive, presetAccess } from '../../utils/default-access';

const defaultAccessCardQueryNode = graphql`
  query defaultAccessCardQuery {
    defaultAccess {
      preset
      applies
    }
  }
`;

const defaultAccessCardMutationNode = graphql`
  mutation defaultAccessCardMutation($input: SetDefaultAccessInput!) {
    setDefaultAccess(input: $input) {
      preset
      applies
    }
  }
`;

/** What new people get when nobody chose their access (roles on). It fails alone: the lists under it stay. */
export function DefaultAccessCard() {
  return (
    <ContentErrorBoundary label="Default access" message="Couldn't load the default for new people.">
      <DefaultAccessLoader />
    </ContentErrorBoundary>
  );
}

function DefaultAccessLoader() {
  return (
    <LoadingSuspense label="Loading the default for new people">
      <DefaultAccessReader />
    </LoadingSuspense>
  );
}

/** In a loading scope (the boundary's fallback) it reads nothing: the card draws its loading form. */
function DefaultAccessReader() {
  return useLoadingScope() ? <DefaultAccessForm saved={null} /> : <DefaultAccessQuery />;
}

function DefaultAccessQuery() {
  const retryKey = useRetryKey();
  const { defaultAccess } = useLazyLoadQuery<defaultAccessCardQuery>(
    defaultAccessCardQueryNode,
    {},
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  // Keyed by what is saved: a pick is over once it is saved, here or by someone else.
  return <DefaultAccessForm key={defaultAccess.preset} saved={defaultAccess} />;
}

function DefaultAccessForm({ saved }: { saved: defaultAccessCardQuery$data['defaultAccess'] | null }) {
  const { toast } = useToast();
  const manage = usePermissionRequirement('USERS_AND_ROLES_MANAGE');
  const scopeOn = useCustomerScopeGate() === 'on';
  const { access: own, refetch: readOwnAccess } = useGrantableAccess(manage.met && saved !== null, 'store-or-network');
  const [picked, setPicked] = useState<AccessPreset | null>(null);
  const [commit, isInFlight] = useMutation<defaultAccessCardMutation>(defaultAccessCardMutationNode);

  // Without the customer scope nobody can be given customers later, so "no customers" is named only where it is saved.
  const presets = ACCESS_PRESETS.filter(
    preset => scopeOn || presetAccess(preset)?.everyCustomer || preset === saved?.preset,
  ).map(preset => {
    const access = presetAccess(preset);
    return { preset, words: access?.words, isBeyondOwn: Boolean(own && access && !mayGive(access, own)) };
  });

  const canSave =
    picked !== null &&
    picked !== saved?.preset &&
    !presets.some(({ preset, isBeyondOwn }) => preset === picked && isBeyondOwn);

  const save = () => {
    if (!picked || !canSave) return;
    commit({
      variables: { input: { preset: picked } },
      // The answer has no `id`: it is put where the card, and the Add Users form, read the default.
      updater: store => {
        const answer = store.getRootField('setDefaultAccess');
        if (answer) store.getRoot().setLinkedRecord(answer, 'defaultAccess');
      },
      onCompleted: ({ setDefaultAccess }) => {
        const words = presetAccess(setDefaultAccess.preset)?.words;
        toast({ title: 'Default for new people saved', description: words, variant: 'success' });
      },
      onError: error => {
        toast({
          title: 'Default not saved',
          description: getRelayErrorMessage(error, 'Failed to save the default for new people'),
          variant: 'destructive',
        });
        // What may be given is not what the card read; a pick that is now too wide stays, and cannot be saved.
        void readOwnAccess();
      },
    });
  };

  return (
    <section
      aria-label="Default for new people"
      className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-m)] content-lg:flex-row content-lg:items-center"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-[var(--spacing-system-xxs)]">
        <h2 className="text-ods-text-primary text-h4">Default for new people</h2>
        <p className="text-ods-text-secondary text-h6">
          The role and customers of people invited without a role, and of those who first sign in or join with SSO.
        </p>
        {saved && !saved.applies && (
          <p className="text-ods-warning text-h6">Not used yet: until roles are on, new people become Admins.</p>
        )}
        {presets.some(({ isBeyondOwn }) => isBeyondOwn) && (
          <p className="text-ods-text-secondary text-h6">You cannot pick a default wider than your own access.</p>
        )}
      </div>
      <div className="flex min-w-0 items-center gap-[var(--spacing-system-sf)] content-lg:w-1/2">
        <div className="min-w-0 flex-1">
          <Select
            value={picked ?? saved?.preset ?? ''}
            onValueChange={preset => setPicked(knownValue(AccessPreset, preset))}
            disabled={!manage.met || isInFlight}
          >
            <SelectTrigger aria-label="Default for new people">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {presets.map(({ preset, words, isBeyondOwn }) => (
                <SelectItem key={preset} value={preset} disabled={isBeyondOwn}>
                  {words}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <RequirementTooltip requires={manage}>
          <Button
            variant="outline"
            onClick={save}
            disabled={isUnmet(manage) || isInFlight || !canSave}
            loading={isInFlight}
          >
            Save
          </Button>
        </RequirementTooltip>
      </div>
    </section>
  );
}
