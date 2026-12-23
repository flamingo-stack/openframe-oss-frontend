import { commitLocalUpdate, type IEnvironment, type RecordProxy } from 'relay-runtime';

/**
 * Takes a signing secret out of the Relay store once its answer has been read: the dialog that shows it holds the only
 * copy. `args` are the request's own, as the store keys the field with them.
 */
export function forgetQueriedSecret(environment: IEnvironment, endpointId: string): void {
  commitLocalUpdate(environment, store => {
    store.getRoot().setValue(undefined, 'webhookEndpointSecret', { id: endpointId });
  });
}

/**
 * Reads a mutation's new secret and takes it out of the store in one go, for the mutation's `updater`: Relay keeps an
 * answer under a root of its own, which only `getRootField` there reaches. `onCompleted` then finds no secret in it.
 */
export function takeAnsweredSecret(answer: RecordProxy | null | undefined): string | null {
  const secret = answer?.getValue('signingSecret');
  answer?.setValue(null, 'signingSecret');
  return typeof secret === 'string' ? secret : null;
}
