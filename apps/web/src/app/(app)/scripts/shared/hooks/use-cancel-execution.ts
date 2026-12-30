import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useCancelExecutionMutation } from '@/__generated__/useCancelExecutionMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';

const cancelExecutionMutation = graphql`
  mutation useCancelExecutionMutation($input: CancelExecutionInput!) {
    cancelExecution(input: $input) {
      executionId
    }
  }
`;

export function useCancelExecution() {
  const { toast } = useToast();
  const [commit, isCancelling] = useMutation<useCancelExecutionMutation>(cancelExecutionMutation);

  const cancelExecution = (machineId: string, executionId: string) => {
    const showError = (error: unknown) => {
      toast({
        title: 'Could not request cancellation',
        description: getRelayErrorMessage(error, 'Try again.'),
        variant: 'destructive',
      });
    };

    commit({
      variables: { input: { machineId, executionId } },
      onCompleted: (response, errors) => {
        if (errors?.length || response.cancelExecution?.executionId !== executionId) {
          showError(errors?.length ? { source: { errors } } : new Error('The server did not acknowledge the request.'));
          return;
        }
        toast({ title: 'Cancellation requested', description: 'Waiting for the device to report the result.' });
      },
      onError: showError,
    });
  };

  return { cancelExecution, isCancelling };
}
