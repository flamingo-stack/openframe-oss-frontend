'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { graphql } from 'react-relay';
import type { useProfileMutationsCreateMutation } from '@/__generated__/useProfileMutationsCreateMutation.graphql';
import type { useProfileMutationsDeleteMutation } from '@/__generated__/useProfileMutationsDeleteMutation.graphql';
import type { useProfileMutationsUpdateDefaultsMutation } from '@/__generated__/useProfileMutationsUpdateDefaultsMutation.graphql';
import type { useProfileMutationsUpdateMutation } from '@/__generated__/useProfileMutationsUpdateMutation.graphql';
import { commitMutationPromise } from '@/lib/relay/commit-mutation';
import {
  MDM_PROFILES_QUERY_KEY,
  type ProfileAssignment,
  type ProfileForm,
  type ProfileIncidentRule,
} from './profile-contract';

const selectedScope = 'SELECTED_ORGANIZATIONS';

function useProfileInvalidation() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: MDM_PROFILES_QUERY_KEY });
}

const createProfileMutation = graphql`
  mutation useProfileMutationsCreateMutation($input: CreateMdmProfileInput!) {
    createMdmProfile(input: $input) {
      id
    }
  }
`;

export function useCreateProfile() {
  const invalidate = useProfileInvalidation();
  return useMutation({
    mutationFn: async (form: ProfileForm) => {
      const { createMdmProfile } = await commitMutationPromise<useProfileMutationsCreateMutation>(
        createProfileMutation,
        {
          input: { ...form, platform: 'WINDOWS', scope: selectedScope },
        },
      );
      return createMdmProfile;
    },
    onSuccess: invalidate,
  });
}

const updateProfileMutation = graphql`
  mutation useProfileMutationsUpdateMutation($input: UpdateMdmProfileInput!) {
    updateMdmProfile(input: $input) {
      id
    }
  }
`;

export function useUpdateProfile() {
  const invalidate = useProfileInvalidation();
  return useMutation({
    mutationFn: (form: ProfileAssignment & { id: string }) =>
      commitMutationPromise<useProfileMutationsUpdateMutation>(updateProfileMutation, {
        input: { ...form, scope: selectedScope },
      }),
    onSuccess: invalidate,
  });
}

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

export function useDeleteProfile() {
  const invalidate = useProfileInvalidation();
  return useMutation({
    mutationFn: async (id: string) => {
      const { deleteMdmProfile } = await commitMutationPromise<useProfileMutationsDeleteMutation>(
        deleteProfileMutation,
        {
          input: { id },
        },
      );
      const error = deleteMdmProfile.userErrors[0]?.message;
      if (error || !deleteMdmProfile.deletedId) throw new Error(error ?? 'The profile could not be removed.');
    },
    onSuccess: invalidate,
  });
}

const updateProfileDefaultsMutation = graphql`
  mutation useProfileMutationsUpdateDefaultsMutation($input: MdmProfileIncidentRuleInput!, $applyToExisting: Boolean!) {
    updateMdmProfileIncidentDefaults(input: $input, applyToExisting: $applyToExisting) {
      createIncident
      severity
      createTicket
      ticketStatusId
      ticketAssigneeId
    }
  }
`;

export function useUpdateProfileDefaults() {
  const invalidate = useProfileInvalidation();
  return useMutation({
    mutationFn: (input: { rule: ProfileIncidentRule; applyToExisting: boolean }) =>
      commitMutationPromise<useProfileMutationsUpdateDefaultsMutation>(updateProfileDefaultsMutation, {
        input: input.rule,
        applyToExisting: input.applyToExisting,
      }),
    onSuccess: invalidate,
  });
}
