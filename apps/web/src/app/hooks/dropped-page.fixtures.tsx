/**
 * A harness for the dropped page (CU-17tkuw6h6m8, CU-17tkuw6h7e7): a reader that reads `store-and-network` is shown,
 * left while its background read is still out, and shown again after the store dropped its page. Over the real reader,
 * a real Relay store and a fake network.
 *
 * Why a reader could fail: a visit draws the stored page and reads it again behind it. When that read answers after the
 * reader is gone, react-relay's `QueryResource` keeps the answer in a cache entry that nothing retains. The store's
 * garbage collection then drops the page, and the next visit with the same variables takes that entry as it is,
 * without checking the store: the root field reads `undefined`, and `const { edges } = data.<field>` throws.
 *
 * In the app the store keeps the last 20 released queries (`lib/relay/environment.ts`), so the page survives a quick
 * look elsewhere and goes after a few more pages. Here the store keeps none (`gcReleaseBufferSize: 0`) and the harness
 * holds the page itself between the visits, then lets go of it. The app's shell always holds queries of its own, so the
 * store's root record is never collected; one held query stands in for them.
 *
 * Every operation is answered from its own artifact: an object for each singular field, an empty list for each plural
 * one, `0` for counts, `false` for flags and `null` for the other scalars. A test can lay its own data over that.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import {
  type ConcreteRequest,
  createOperationDescriptor,
  type Disposable,
  Environment,
  type GraphQLResponse,
  Network,
  RecordSource,
  Store,
  type Variables,
} from 'relay-runtime';
import { artifactsByName } from './relay-artifacts.fixtures';

/** A normalization selection, as far as the answers below read it. */
interface Selection {
  kind: string;
  name?: string;
  alias?: string | null;
  plural?: boolean;
  concreteType?: string | null;
  type?: string;
  abstractKey?: string | null;
  condition?: string;
  passingValue?: boolean;
  selections?: readonly Selection[];
}

type Data = Record<string, unknown>;

/** The concrete type an abstract field answers with: its first inline fragment's, else a plain `Node`. */
function concreteTypeOf(field: Selection): string {
  return field.concreteType ?? field.selections?.find(child => child.kind === 'InlineFragment')?.type ?? 'Node';
}

/** The data an empty tenant answers to `selections`: the fields of one object meet on it, whichever selection asked. */
function emptyData(selections: readonly Selection[], variables: Variables): Data {
  let lastId = 0;
  const scalar = (name: string, typename: string): unknown => {
    if (name === '__typename') return typename;
    if (name === 'id') return `${typename}-${(lastId += 1)}`;
    if (/^(has|is|can)[A-Z]/.test(name)) return false;
    if (/count$|^total|total$/i.test(name)) return 0;
    return null;
  };

  const fill = (within: readonly Selection[], typename: string, base: Data): Data => {
    const out: Data = { ...base };
    for (const selection of within) {
      const key = selection.alias ?? selection.name ?? '';
      const inner = selection.selections ?? [];
      switch (selection.kind) {
        case 'ScalarField':
          if (!(key in out)) out[key] = scalar(selection.name ?? key, typename);
          break;
        case 'LinkedField': {
          if (selection.plural) {
            out[key] ??= [];
            break;
          }
          const type = concreteTypeOf(selection);
          out[key] = fill(inner, type, (out[key] as Data | undefined) ?? { __typename: type });
          break;
        }
        case 'Condition':
          if (Boolean(variables[selection.condition ?? '']) === selection.passingValue) {
            Object.assign(out, fill(inner, typename, out));
          }
          break;
        case 'InlineFragment':
          if (selection.type === typename || selection.abstractKey) Object.assign(out, fill(inner, typename, out));
          break;
        case 'TypeDiscriminator':
          if (selection.abstractKey) out[selection.abstractKey] = typename;
          break;
        case 'Defer':
        case 'Stream':
          Object.assign(out, fill(inner, typename, out));
          break;
        default:
          // Client extensions, handles, resolvers and module imports carry nothing the server answers.
          break;
      }
    }
    return out;
  };

  return fill(selections, 'Query', {});
}

/** `patch` laid over `base`: objects merge key by key, anything else replaces. */
function overlay(base: Data, patch: Data): Data {
  const out: Data = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const below = out[key];
    out[key] =
      value && below && typeof value === 'object' && typeof below === 'object' && !Array.isArray(value)
        ? overlay(below as Data, value as Data)
        : value;
  }
  return out;
}

/** The answer an empty tenant gives to `name`, from its artifact, with `patch` laid over it. */
export function emptyAnswer(name: string, variables: Variables, patch: Data = {}): Data {
  const artifact = artifactsByName.get(name) as ConcreteRequest | undefined;
  if (!artifact?.operation) throw new Error(`No compiled operation named ${name}`);
  return overlay(emptyData(artifact.operation.selections as readonly Selection[], variables), patch);
}

export interface SeenRequest {
  name: string;
  variables: Variables;
}

export interface DroppedPageHarnessOptions {
  /** Data laid over an operation's empty answer, by operation name. */
  answers?: Record<string, Data | ((variables: Variables) => Data)>;
  /** An operation the shell holds for the whole session (it reads nothing of the list); keeps `client:root`. */
  shellQuery?: string;
}

export function droppedPageHarness({
  answers = {},
  shellQuery = 'useDirectoryGateQuery',
}: DroppedPageHarnessOptions = {}) {
  const state = {
    requests: [] as SeenRequest[],
    /** Every error a boundary caught or nothing caught, in the order React reported them. */
    errors: [] as unknown[],
    /** Operations whose reads wait for `answerHeldReads` instead of answering at once. */
    holding: new Set<string>(),
    held: [] as (() => void)[],
    /** Operations whose reads fail with no data, as a server that is down answers them. */
    failing: new Set<string>(),
    environment: null as Environment | null,
    /** The REST reads a page makes beside its list: none of them answers (the test stubs `fetch`). */
    queryClient: null as QueryClient | null,
    container: null as HTMLDivElement | null,
    root: null as Root | null,
  };

  function answer(name: string, variables: Variables): GraphQLResponse {
    const given = answers[name];
    const data = emptyAnswer(name, variables, typeof given === 'function' ? given(variables) : given);
    return { data } as GraphQLResponse;
  }

  const settle = async (ms = 10) => {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, ms));
    });
  };

  /**
   * Settles until `done` holds, for at most two seconds: React reveals a boundary whose fallback was shown up to 300ms
   * later.
   */
  async function settleUntil(done: () => boolean) {
    for (let waited = 0; waited < 2000 && !done(); waited += 50) await settle(50);
  }

  function environment(): Environment {
    if (!state.environment) throw new Error('droppedPageHarness: setup() has not run');
    return state.environment;
  }

  /** One page of the app at a time, as the router swaps them: the reader, or the page the user went to instead. */
  async function show(element: ReactElement | null) {
    // Awaited: a reader that suspends inside a synchronous `act` leaves its retry in act's queue, never run.
    await act(async () =>
      state.root?.render(
        <QueryClientProvider client={state.queryClient ?? new QueryClient()}>
          <RelayEnvironmentProvider environment={environment()}>{element ?? <div />}</RelayEnvironmentProvider>
        </QueryClientProvider>,
      ),
    );
    await settle();
  }

  const reads = (name: string) => state.requests.filter(request => request.name === name);

  /** What a case that went wrong saw: the reads, the errors and the page's text, for its failure message. */
  const seen = () =>
    `; read ${JSON.stringify(state.requests.map(request => request.name))}; errors ${JSON.stringify(messages(state.errors))}; drawn "${state.container?.textContent ?? ''}"`;

  /** The store holds the reader's page between two visits, as the app's release buffer does; dispose to let it go. */
  function keep(name: string): Disposable {
    const variables = reads(name)[0]?.variables;
    if (!variables) throw new Error(`${name} was never read`);
    const artifact = artifactsByName.get(name) as ConcreteRequest;
    return environment().retain(createOperationDescriptor(artifact, variables));
  }

  async function answerHeldReads() {
    const held = state.held;
    state.held = [];
    for (const release of held) release();
    await settle();
  }

  return {
    state,
    settle,
    settleUntil,
    show,
    reads,
    text: () => state.container?.textContent ?? '',

    setup() {
      state.requests = [];
      state.errors = [];
      state.holding = new Set();
      state.held = [];
      state.failing = new Set();
      state.environment = new Environment({
        network: Network.create(async (request, variables) => {
          state.requests.push({ name: request.name, variables });
          if (state.failing.has(request.name)) throw new Error(`${request.name} failed`);
          const response = answer(request.name, variables);
          if (!state.holding.has(request.name)) return response;
          return new Promise<GraphQLResponse>(resolve => state.held.push(() => resolve(response)));
        }),
        // Nothing released is kept: what leaves the screen goes at the next collection (see the file's comment).
        store: new Store(new RecordSource(), { gcReleaseBufferSize: 0 }),
      });
      state.queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const shellQueryArtifact = artifactsByName.get(shellQuery) as ConcreteRequest;
      state.environment.retain(createOperationDescriptor(shellQueryArtifact, {}));
      state.container = document.createElement('div');
      document.body.appendChild(state.container);
      state.root = createRoot(state.container, {
        onCaughtError: error => state.errors.push(error),
        onUncaughtError: error => state.errors.push(error),
      });
    },

    teardown() {
      act(() => state.root?.unmount());
      state.container?.remove();
      state.queryClient?.clear();
    },

    /**
     * The reader is drawn twice; the second time the user leaves before its background read of `list` answers, and
     * the store then drops the page. Ends on what the user went to instead: `leave`'s element, by default another page
     * (a tab beside the list keeps the page, and whatever boundary sits above the tabs).
     */
    async loseThePage(visit: () => ReactElement, list: string, leave: () => ReactElement | null = () => null) {
      // First visit.
      await show(visit());
      await settleUntil(() => reads(list).length > 0 && state.held.length === 0);
      if (reads(list).length !== 1) throw new Error(`${list}: ${reads(list).length} reads on the first visit${seen()}`);
      const kept = keep(list);
      await show(leave());

      // Back on the reader: the stored page is drawn while it is read again behind it, and the user leaves before that
      // read answers.
      state.holding.add(list);
      await show(visit());
      await settleUntil(() => state.held.length > 0);
      if (state.held.length !== 1)
        throw new Error(`${list}: ${state.held.length} reads held on the second visit${seen()}`);
      await show(leave());
      state.holding.delete(list);
      await answerHeldReads();

      // A few pages later the store has dropped the reader's page.
      kept.dispose();
      await settle();
    },
  };
}

/** The message of each error React reported, for an assertion that names them. */
export function messages(errors: readonly unknown[]): string[] {
  return errors.map(error => (error instanceof Error ? error.message : String(error)));
}
