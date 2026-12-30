'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useTagMutations_CreateTagMutation as CreateTagMutationType } from '@/__generated__/useTagMutations_CreateTagMutation.graphql';
import type { useTagMutations_DeleteTagMutation as DeleteTagMutationType } from '@/__generated__/useTagMutations_DeleteTagMutation.graphql';
import type { useTagMutations_UpdateTagMutation as UpdateTagMutationType } from '@/__generated__/useTagMutations_UpdateTagMutation.graphql';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';

const createTagMutation = graphql`
  mutation useTagMutations_CreateTagMutation(
    $key: String!
    $entityType: String!
    $description: String
    $color: String
  ) {
    createTag(key: $key, entityType: $entityType, description: $description, color: $color) {
      id
      key
      description
      color
      entityType
      createdAt
    }
  }
`;

const updateTagMutation = graphql`
  mutation useTagMutations_UpdateTagMutation($id: ID!, $key: String, $description: String, $color: String) {
    updateTag(id: $id, key: $key, description: $description, color: $color) {
      id
      key
      description
      color
      entityType
      createdAt
    }
  }
`;

const deleteTagMutation = graphql`
  mutation useTagMutations_DeleteTagMutation($id: ID!) {
    deleteTag(id: $id)
  }
`;

export function useCreateTagMutation() {
  const { toast } = useToast();
  const [commit, isInFlight] = useMutation<CreateTagMutationType>(createTagMutation);

  const createTag = useCallback(
    (
      variables: { key: string; entityType: string; description?: string; color?: string },
      onCompleted?: (id: string) => void,
      onError?: (error: Error) => void,
    ) => {
      commit({
        variables,
        onCompleted: response => {
          const id = response.createTag?.id;
          if (id) onCompleted?.(id);
        },
        onError: (error: Error) => {
          onError?.(error);
          toast({ title: 'Error', description: error.message || 'Failed to create tag', variant: 'destructive' });
        },
      });
    },
    [commit, toast],
  );

  return { createTag, isInFlight };
}

export function useUpdateTagMutation() {
  const { toast } = useToast();
  const [commit, isInFlight] = useMutation<UpdateTagMutationType>(updateTagMutation);

  const updateTag = useCallback(
    (variables: { id: string; key?: string; description?: string; color?: string }, onCompleted?: () => void) => {
      commit({
        variables,
        onCompleted: () => {
          onCompleted?.();
        },
        onError: (error: Error) => {
          toast({ title: 'Error', description: error.message || 'Failed to update tag', variant: 'destructive' });
        },
      });
    },
    [commit, toast],
  );

  return { updateTag, isInFlight };
}

/**
 * Deletes a tag for every customer that uses it, so a person limited to some (RBAC customer scope) may not:
 * `mayDelete` is false and a picker draws no delete button (the lib's pickers have no place for a reason on it).
 * Creating a tag and assigning one stay open to them.
 */
export function useDeleteTagMutation() {
  const { toast } = useToast();
  const mayDelete = useCustomerLimit() !== 'limited';
  const [commit, isInFlight] = useMutation<DeleteTagMutationType>(deleteTagMutation);

  const deleteTag = useCallback(
    (id: string, onCompleted?: () => void) => {
      commit({
        variables: { id },
        // Drop the deleted Tag record from the store so any Relay-driven picker /
        // list stops rendering it without waiting for a refetch. (REST callers,
        // e.g. tickets, are unaffected — they refetch their own react-query list.)
        updater: store => store.delete(id),
        onCompleted: () => {
          onCompleted?.();
        },
        onError: (error: Error) => {
          toast({ title: 'Error', description: error.message || 'Failed to delete tag', variant: 'destructive' });
        },
      });
    },
    [commit, toast],
  );

  return { deleteTag, isInFlight, mayDelete };
}
