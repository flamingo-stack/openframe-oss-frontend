/**
 * Not the same person: the pair leaves the customer's possible duplicates for good, and the count with it. A pair
 * someone else decided first leaves too and reads as already decided; any other refusal keeps it.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  commitLocalUpdate,
  Environment,
  Network,
  RecordSource,
  type RecordSourceSelectorProxy,
  Store,
} from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { commit, toast } = vi.hoisted(() => ({ commit: vi.fn(), toast: vi.fn() }));

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useMutation: () => [commit, false],
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));

import type { DuplicatePair } from './possible-duplicate-pair';
import { pairLeavesList, removeDuplicatePair, useDismissDuplicate } from './use-dismiss-duplicate';

const CONNECTION = 'client:root:__possibleDuplicates_possibleDuplicates_connection(organizationId:"org-1")';

/** A store holding the customer's list: two pairs and their count. */
function listStore(totalCount = 2): Environment {
  const environment = new Environment({
    network: Network.create(async () => ({ data: {} })),
    store: new Store(new RecordSource()),
  });
  commitLocalUpdate(environment, store => {
    const connection = store.create(CONNECTION, 'PossibleDuplicateConnection');
    connection.setValue(totalCount, 'totalCount');
    const edges = ['dup-1', 'dup-2'].map(id => {
      const node = store.create(id, 'PossibleDuplicate');
      node.setValue(id, 'id');
      const edge = store.create(`${CONNECTION}:edge:${id}`, 'PossibleDuplicateEdge');
      edge.setLinkedRecord(node, 'node');
      return edge;
    });
    connection.setLinkedRecords(edges, 'edges');
  });
  return environment;
}

function read(environment: Environment): { ids: string[]; totalCount: unknown } {
  const connection = environment.getStore().getSource().get(CONNECTION) as Record<string, unknown>;
  const refs = (connection.edges as { __refs: string[] }).__refs;
  const ids = refs.map(ref => {
    const edge = environment.getStore().getSource().get(ref) as { node: { __ref: string } };
    return edge.node.__ref;
  });
  return { ids, totalCount: connection.totalCount };
}

const update = (environment: Environment, run: (store: RecordSourceSelectorProxy) => void) =>
  commitLocalUpdate(environment, run);

describe('removeDuplicatePair', () => {
  it('takes the pair off the list and the count down by one', () => {
    const environment = listStore();
    update(environment, store => removeDuplicatePair(store, CONNECTION, 'dup-1'));
    expect(read(environment)).toEqual({ ids: ['dup-2'], totalCount: 1 });
  });

  it('counts a pair once, whatever answers twice for it', () => {
    const environment = listStore();
    update(environment, store => removeDuplicatePair(store, CONNECTION, 'dup-1'));
    update(environment, store => removeDuplicatePair(store, CONNECTION, 'dup-1'));
    expect(read(environment)).toEqual({ ids: ['dup-2'], totalCount: 1 });
  });

  it('never counts below zero', () => {
    const environment = listStore(0);
    update(environment, store => removeDuplicatePair(store, CONNECTION, 'dup-1'));
    expect(read(environment).totalCount).toBe(0);
  });
});

describe('pairLeavesList', () => {
  it('lets the pair go when it was dismissed now, or decided by someone else', () => {
    expect(pairLeavesList({ dismissedId: 'dup-1', userErrors: [] })).toBe(true);
    expect(
      pairLeavesList({ dismissedId: null, userErrors: [{ code: 'DUPLICATE_NOT_FOUND', message: '', field: null }] }),
    ).toBe(true);
  });

  it('keeps the pair after any other refusal, or no answer', () => {
    expect(pairLeavesList({ dismissedId: null, userErrors: [{ code: 'FORBIDDEN', message: 'No', field: null }] })).toBe(
      false,
    );
    expect(pairLeavesList(null)).toBe(false);
  });
});

const PAIR: DuplicatePair = {
  id: 'dup-1',
  reasons: 'Same name · Same phone',
  synced: { id: 'p-1', name: 'Misha Nosan', line: null, origin: 'Synced', href: '/users/details?id=p-1' },
  handMade: { id: 'p-2', name: 'M. Nosan', line: null, origin: 'Added by hand', href: '/users/details?id=p-2' },
  joinHref: '/users/link?id=p-1&with=p-2',
};

let container: HTMLDivElement;
let root: Root;
let hook: ReturnType<typeof useDismissDuplicate> | null;

function Harness() {
  const dismiss = useDismissDuplicate(CONNECTION);
  useEffect(() => {
    hook = dismiss;
  });
  return null;
}

describe('useDismissDuplicate', () => {
  beforeEach(() => {
    hook = null;
    commit.mockReset();
    toast.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<Harness />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('sends the pair at once, with no question, and says the two are kept apart', () => {
    act(() => hook?.dismiss(PAIR));
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({ variables: { input: { id: 'dup-1' } } }));
    expect(hook?.dismissingId).toBe('dup-1');

    const environment = listStore();
    const { updater, onCompleted } = commit.mock.calls[0][0];
    const payload = { dismissPossibleDuplicate: { dismissedId: 'dup-1', userErrors: [] } };
    update(environment, store => updater(store, payload));
    act(() => onCompleted(payload));

    expect(read(environment)).toEqual({ ids: ['dup-2'], totalCount: 1 });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Kept apart', variant: 'success' }));
    expect(hook?.dismissingId).toBeNull();
  });

  it('reads a pair someone else decided as already decided, and takes it off the list', () => {
    act(() => hook?.dismiss(PAIR));
    const environment = listStore();
    const { updater, onCompleted } = commit.mock.calls[0][0];
    const payload = {
      dismissPossibleDuplicate: {
        dismissedId: null,
        userErrors: [{ code: 'DUPLICATE_NOT_FOUND', message: '', field: null }],
      },
    };
    update(environment, store => updater(store, payload));
    act(() => onCompleted(payload));

    expect(read(environment).ids).toEqual(['dup-2']);
    expect(toast).toHaveBeenCalledWith({
      title: 'Already decided',
      description: 'Someone already decided this.',
      variant: 'info',
    });
  });
});
