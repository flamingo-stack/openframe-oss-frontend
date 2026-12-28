import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactElement } from 'react';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, type GraphQLResponse, Network, RecordSource, type RequestParameters, Store } from 'relay-runtime';
import { mount } from '@/app/components/shared/live-table.fixtures';
import { toGlobalId } from '@/lib/relay-id';
import { useAuthStore } from '@/stores';

/**
 * A tenant of two people behind a real Relay environment, for the tests of who may list them (View on Users and roles):
 * what the pickers draw, and whether `users` or a user's `node` was asked for at all. Over the real gates, so the test
 * mocks the session with `sessionOf` and `react-relay` with `withArtifacts`.
 */

/** The signed-in person; `/me` gives their name, their own profile is not read without the permission. */
export const ME = { id: 'u-me', email: 'sam@acme.test', displayName: 'Sam Doe' };
const NAMES: Record<string, [string, string]> = { 'u-me': ['Sam', 'Doe'], 'u-ann': ['Ann', 'Lee'] };

/** The people reads sent since the last mount, by operation name. */
export const asked: string[] = [];

function person(rawId: string) {
  const [firstName, lastName] = NAMES[rawId] ?? ['Unknown', rawId];
  return {
    __typename: 'User',
    __isNode: 'User',
    id: toGlobalId('User', rawId),
    firstName,
    lastName,
    email: `${rawId}@acme.test`,
    status: 'ACTIVE',
    image: null,
  };
}

function answer({ name }: RequestParameters, { ids }: { ids?: string[] }): GraphQLResponse {
  asked.push(name);
  if (name === 'useAssigneeOptionsQuery') {
    return { data: { users: { edges: ['u-ann', 'u-me'].map(id => ({ node: person(id) })) } } };
  }
  if (name === 'useUsersByIdQuery') {
    return {
      data: {
        nodes: (ids ?? []).map(id => Object.keys(NAMES).find(raw => toGlobalId('User', raw) === id) ?? id).map(person),
      },
    };
  }
  throw new Error(`Not a people read: ${name}`);
}

/** Lets debounces, answers and effects land. */
export const settle = (ms = 30) => act(async () => void (await new Promise(resolve => setTimeout(resolve, ms))));

/** Draws a surface that names or lists people, signed in as {@link ME}, and waits for the answers. */
export async function mountWithPeople(ui: ReactElement) {
  asked.length = 0;
  useAuthStore.setState({ user: { ...ME }, isAuthenticated: true });
  const environment = new Environment({
    network: Network.create(answer),
    store: new Store(new RecordSource()),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = mount(
    <QueryClientProvider client={client}>
      <RelayEnvironmentProvider environment={environment}>{ui}</RelayEnvironmentProvider>
    </QueryClientProvider>,
  );
  await settle();
  return view;
}
