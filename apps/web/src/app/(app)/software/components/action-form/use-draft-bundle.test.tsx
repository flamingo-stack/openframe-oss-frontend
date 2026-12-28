// The draft bundle of the Install / Update Software form: nobody clicks for its create, and a mutation passes the
// request gate, so it waits for the subscription to answer open (CU-17tkuw6g5tv).

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useDraftBundle } from './use-draft-bundle';

const spies = vi.hoisted(() => ({ subscriptionOpen: false, commitMutation: vi.fn(), environment: {} }));

vi.mock('react-relay', () => ({
  commitMutation: spies.commitMutation,
  graphql: () => ({}),
  useFragment: (_fragment: unknown, key: unknown) => key,
  useRelayEnvironment: () => spies.environment,
}));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({
  useSubscriptionOpen: () => spies.subscriptionOpen,
}));
vi.mock('@/lib/relay/environment', () => ({ sendGraphqlKeepalive: () => {} }));

function Form({ enabled }: { enabled: boolean }) {
  useDraftBundle({ enabled });
  return null;
}

let root: Root;
const render = (enabled: boolean) => act(() => root.render(<Form enabled={enabled} />));

beforeEach(() => {
  spies.subscriptionOpen = false;
  spies.commitMutation.mockReset();
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

it('opens the draft once the form is live and the subscription is open, not before', () => {
  render(false);
  render(true);
  expect(spies.commitMutation).not.toHaveBeenCalled();

  spies.subscriptionOpen = true;
  render(true);
  expect(spies.commitMutation).toHaveBeenCalledTimes(1);
});
