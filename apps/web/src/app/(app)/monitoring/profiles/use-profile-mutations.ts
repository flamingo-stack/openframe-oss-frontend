'use client';

import { partialMatchKey, type Query, useMutation, useQueryClient } from '@tanstack/react-query';
import { graphql } from 'react-relay';
import type { useProfileMutationsCreateMutation } from '@/__generated__/useProfileMutationsCreateMutation.graphql';
import type { useProfileMutationsDeleteMutation } from '@/__generated__/useProfileMutationsDeleteMutation.graphql';
import type { useProfileMutationsUpdateMutation } from '@/__generated__/useProfileMutationsUpdateMutation.graphql';
import { MdmPlatform, MdmScope } from '@/generated/schema-enums';
import { commitMutationPromise } from '@/lib/relay/commit-mutation';
import {
  profileKeys,
  type ProfileAssignment,
  type ProfileForm,
  profileRuleInput,
  stripXmlDeclaration,
} from './profile-contract';

function useProfileInvalidation() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: profileKeys.all });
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
          input: {
            ...form,
            payload: stripXmlDeclaration(form.payload),
            incidentRule: profileRuleInput(form.incidentRule),
            platform: MdmPlatform.WINDOWS,
            scope: MdmScope.SELECTED_ORGANIZATIONS,
          },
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
        input: { ...form, incidentRule: profileRuleInput(form.incidentRule), scope: MdmScope.SELECTED_ORGANIZATIONS },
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
  const client = useQueryClient();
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
    onSuccess: async (_, id) => {
      // The removed profile's own reads go stale without a refetch: the page showing it leaves at once, and refetching
      // them first would draw it as missing before it does. Every other profile view (a list, the Mingo picker) refetches.
      const ownReads = [profileKeys.profile(id), profileKeys.devices(id)];
      const ownRead = ({ queryKey }: Query) => ownReads.some(key => partialMatchKey(queryKey, key));
      await Promise.all([
        client.invalidateQueries({ queryKey: profileKeys.all, predicate: ownRead, refetchType: 'none' }),
        client.invalidateQueries({ queryKey: profileKeys.all, predicate: query => !ownRead(query) }),
      ]);
    },
  });
}
