'use client';

import { graphql, useMutation } from 'react-relay';
import type { MutationParameters } from 'relay-runtime';
import type { useProfileMutationsCreateMutation } from '@/__generated__/useProfileMutationsCreateMutation.graphql';
import type { useProfileMutationsDeleteMutation } from '@/__generated__/useProfileMutationsDeleteMutation.graphql';
import type { useProfileMutationsRetryMutation } from '@/__generated__/useProfileMutationsRetryMutation.graphql';
import type { useProfileMutationsUpdateDefaultsMutation } from '@/__generated__/useProfileMutationsUpdateDefaultsMutation.graphql';
import type { useProfileMutationsUpdateMutation } from '@/__generated__/useProfileMutationsUpdateMutation.graphql';
import { MdmPlatform, MdmScope } from '@/generated/schema-enums';
import { markListChanged } from '@/lib/list-refresh';
import {
  type ProfileAssignment,
  type ProfileForm,
  type ProfileIncidentRule,
  profileRuleInput,
  stripXmlDeclaration,
} from './profile-contract';

const createProfileMutation = graphql`
  mutation useProfileMutationsCreateMutation($input: CreateMdmProfileInput!) {
    createMdmProfile(input: $input) {
      id
    }
  }
`;

// The answer carries the page's fields, so the profile's page and its list row are redrawn from the store.
const updateProfileMutation = graphql`
  mutation useProfileMutationsUpdateMutation($input: UpdateMdmProfileInput!) {
    updateMdmProfile(input: $input) {
      ...profileRecord_profile
      ...profileRow_profile
    }
  }
`;

const deleteProfileMutation = graphql`
  mutation useProfileMutationsDeleteMutation($input: MutationDeleteInput!) {
    deleteMdmProfile(input: $input) {
      deletedId
      userErrors {
        message
      }
    }
  }
`;

// `id`, not `profileId`: the gateway's WAF answers 502 to variables holding a `profileId` key.
const retryProfileMutation = graphql`
  mutation useProfileMutationsRetryMutation($id: ID!, $machineId: String!) {
    retryMdmProfile(profileId: $id, machineId: $machineId) {
      status
    }
  }
`;

const updateProfileDefaultsMutation = graphql`
  mutation useProfileMutationsUpdateDefaultsMutation($input: MdmProfileIncidentRuleInput!, $applyToExisting: Boolean!) {
    updateMdmProfileIncidentDefaults(input: $input, applyToExisting: $applyToExisting) {
      ...profileRecord_rule
    }
  }
`;

type Commit<T extends MutationParameters> = ReturnType<typeof useMutation<T>>[0];

/** A commit as a promise of its answer: an error in the payload rejects with its message. */
export function commitAsync<T extends MutationParameters>(
  commit: Commit<T>,
  variables: T['variables'],
  updater?: Parameters<Commit<T>>[0]['updater'],
) {
  return new Promise<T['response']>((resolve, reject) => {
    commit({
      variables,
      updater,
      onCompleted: (response, errors) => (errors?.length ? reject(new Error(errors[0].message)) : resolve(response)),
      onError: reject,
    });
  });
}

export function useUpdateProfileDefaults() {
  const [commit, isPending] = useMutation<useProfileMutationsUpdateDefaultsMutation>(updateProfileDefaultsMutation);
  return {
    isPending,
    commit: async (rule: ProfileIncidentRule, applyToExisting: boolean) => {
      await commitAsync(commit, { input: profileRuleInput(rule), applyToExisting }, store => {
        const defaults = store.getRootField('updateMdmProfileIncidentDefaults');
        if (defaults) store.getRoot().setLinkedRecord(defaults, 'mdmProfileIncidentDefaults');
      });
      if (applyToExisting) markListChanged('mdmProfiles');
    },
  };
}

export function useCreateProfile() {
  const [commit, isPending] = useMutation<useProfileMutationsCreateMutation>(createProfileMutation);
  return {
    isPending,
    commit: async (form: ProfileForm) => {
      const { createMdmProfile } = await commitAsync(commit, {
        input: {
          ...form,
          payload: stripXmlDeclaration(form.payload),
          incidentRule: profileRuleInput(form.incidentRule),
          platform: MdmPlatform.WINDOWS,
          scope: MdmScope.SELECTED_ORGANIZATIONS,
        },
      });
      markListChanged('mdmProfiles');
      return createMdmProfile;
    },
  };
}

export function useUpdateProfile() {
  const [commit, isPending] = useMutation<useProfileMutationsUpdateMutation>(updateProfileMutation);
  return {
    isPending,
    commit: async (form: ProfileAssignment & { id: string }) => {
      await commitAsync(commit, {
        input: { ...form, incidentRule: profileRuleInput(form.incidentRule), scope: MdmScope.SELECTED_ORGANIZATIONS },
      });
      // A new customer moves the profile in and out of the list's customer filter and changes its device counts.
      markListChanged('mdmProfiles');
    },
  };
}

/**
 * Nothing is read again: the page showing the profile leaves at once, and reading it first would draw it as missing
 * before it does. Every other profile read asks the network when it mounts.
 */
export function useDeleteProfile() {
  const [commit, isPending] = useMutation<useProfileMutationsDeleteMutation>(deleteProfileMutation);
  return {
    isPending,
    commit: async (id: string) => {
      const { deleteMdmProfile } = await commitAsync(commit, { input: { id } });
      const error = deleteMdmProfile.userErrors[0]?.message;
      if (error || !deleteMdmProfile.deletedId) throw new Error(error ?? 'The profile could not be removed.');
    },
  };
}

/** A failed profile sent to the device again: its row, the device's profiles and the list's counts are read again. */
export function useRetryProfile() {
  const [commit, isPending] = useMutation<useProfileMutationsRetryMutation>(retryProfileMutation);
  return {
    isPending,
    commit: async (id: string, machineId: string) => {
      await commitAsync(commit, { id, machineId });
      markListChanged('mdmProfiles');
    },
  };
}
