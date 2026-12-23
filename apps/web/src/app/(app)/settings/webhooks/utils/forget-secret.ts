import { commitLocalUpdate, type IEnvironment } from 'relay-runtime';

/**
 * Takes a signing secret out of the Relay store once its answer has been read: the dialog that shows it holds the only
 * copy. `args` are the request's own, as the store keys the field with them.
 */
export function forgetQueriedSecret(environment: IEnvironment, endpointId: string): void {
  commitLocalUpdate(environment, store => {
    store.getRoot().setValue(undefined, 'webhookEndpointSecret', { id: endpointId });
  });
}

export function forgetAnsweredSecret(
  environment: IEnvironment,
  mutationField: 'createWebhookEndpoint' | 'rotateWebhookEndpointSecret',
  args: Record<string, unknown>,
): void {
  commitLocalUpdate(environment, store => {
    store.getRoot().getLinkedRecord(mutationField, args)?.setValue(undefined, 'signingSecret');
  });
}
