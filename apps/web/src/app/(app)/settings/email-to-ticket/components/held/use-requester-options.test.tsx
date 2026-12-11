import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type DocumentNode, Kind, print } from 'graphql';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { useRequesterOptions } from './use-requester-options';

const fetchQuery = vi.hoisted(() => vi.fn());

vi.mock('react-relay', async () => {
  const { parse } = await import('graphql');
  return { fetchQuery, graphql: (strings: TemplateStringsArray) => parse(strings[0] ?? '') };
});

vi.mock('@/lib/relay', () => ({ getRelayEnvironment: () => ({}) }));

let root: Root;
let client: QueryClient;
let container: HTMLDivElement;

function RequesterOptions() {
  const { options, error } = useRequesterOptions('customer-1', 'alex');
  return <output aria-label={error}>{JSON.stringify(options)}</output>;
}

async function show() {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RequesterOptions />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

function setFlags(phase1: boolean, phase2: boolean) {
  useFeatureFlagsStore.getState().setFlags([
    { name: 'tenant-management', enabled: phase1 },
    { name: 'tenant-management-v2', enabled: phase2 },
  ]);
}

function requestedSelections() {
  const operation = (fetchQuery.mock.calls[0]?.[1] as DocumentNode).definitions[0];
  if (operation?.kind !== Kind.OPERATION_DEFINITION) throw new Error('Expected a GraphQL operation');
  return operation.selectionSet.selections.flatMap(selection =>
    selection.kind === Kind.FIELD
      ? [
          {
            field: selection.name.value,
            alias: selection.alias?.value,
            source: selection.arguments?.find(arg => arg.name.value === 'source')?.value,
          },
        ]
      : [],
  );
}

describe('held email requester options', () => {
  beforeEach(() => {
    container = document.createElement('div');
    root = createRoot(container);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    fetchQuery.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
    client.clear();
    useFeatureFlagsStore.getState().reset();
  });

  it('finds synced requester accounts through the flag-off schema when either Directory flag is off', async () => {
    setFlags(false, true);
    fetchQuery.mockReturnValue({
      toPromise: async () => ({
        microsoft: { edges: [{ node: { id: 'microsoft-1', displayName: 'Alex Lee', email: 'alex@ms.invalid' } }] },
        google: { edges: [{ node: { id: 'google-1', displayName: 'Alex Smith', email: null } }] },
      }),
    });

    await show();

    expect(requestedSelections()).toEqual([
      { field: 'orgUsers', alias: 'microsoft', source: expect.objectContaining({ value: 'MICROSOFT_365' }) },
      { field: 'orgUsers', alias: 'google', source: expect.objectContaining({ value: 'GOOGLE_WORKSPACE' }) },
    ]);
    expect(fetchQuery.mock.calls[0]?.[2]).toEqual({ organizationId: 'customer-1', search: 'alex', first: 50 });
    expect(JSON.parse(container.textContent ?? '')).toEqual([
      { value: 'microsoft-1', label: 'Alex Lee', description: 'alex@ms.invalid' },
      { value: 'google-1', label: 'Alex Smith' },
    ]);
  });

  it('keeps the grouped requester search when both Directory flags are on', async () => {
    setFlags(true, true);
    fetchQuery.mockReturnValue({
      toPromise: async () => ({
        directoryUsers: {
          edges: [
            {
              node: {
                displayName: 'Alex Lee',
                email: 'alex@ms.invalid',
                accounts: [{ id: 'microsoft-1', source: 'MICROSOFT_365' }],
              },
            },
          ],
        },
      }),
    });

    await show();

    expect(requestedSelections()).toEqual([{ field: 'directoryUsers' }]);
    expect(JSON.parse(container.textContent ?? '')).toEqual([
      { value: 'microsoft-1', label: 'Alex Lee', description: 'alex@ms.invalid' },
    ]);
  });

  it('offers a person by a synced account, and not one added by hand (QA D14)', async () => {
    setFlags(true, true);
    const person = (displayName: string, ...accounts: { id: string; source: string }[]) => ({
      node: { displayName, email: null, accounts },
    });
    const byHand = { id: 'manual-1', source: 'OPENFRAME' };
    fetchQuery.mockReturnValue({
      toPromise: async () => ({
        directoryUsers: {
          edges: [
            person('Added by hand', byHand),
            person('Both, Microsoft', byHand, { id: 'microsoft-1', source: 'MICROSOFT_365' }),
            person('Both, Google', byHand, { id: 'google-1', source: 'GOOGLE_WORKSPACE' }),
          ],
        },
      }),
    });

    await show();

    expect(print(fetchQuery.mock.calls[0]?.[1] as DocumentNode)).toMatch(/accounts {\s+id\s+source\s+}/);
    expect(JSON.parse(container.textContent ?? '')).toEqual([
      { value: 'microsoft-1', label: 'Both, Microsoft' },
      { value: 'google-1', label: 'Both, Google' },
    ]);
  });

  it('shows all synced accounts returned by the two bounded search results', async () => {
    setFlags(false, false);
    const accounts = (source: string) => ({
      edges: Array.from({ length: 50 }, (_, index) => ({
        node: { id: `${source}-${index}`, displayName: `Alex ${index}`, email: null },
      })),
    });
    fetchQuery.mockReturnValue({ toPromise: async () => ({ microsoft: accounts('ms'), google: accounts('gw') }) });

    await show();

    expect(JSON.parse(container.textContent ?? '')).toHaveLength(100);
  });

  it('waits for the Directory flags before requesting accounts', async () => {
    fetchQuery.mockReturnValue({ toPromise: async () => ({ directoryUsers: { edges: [] } }) });

    await show();

    expect(fetchQuery).not.toHaveBeenCalled();
  });

  it('distinguishes a failed requester lookup from a search with no matches', async () => {
    setFlags(false, false);
    fetchQuery.mockReturnValue({ toPromise: async () => Promise.reject(new Error('Requester lookup unavailable')) });

    await show();

    expect(container.querySelector('output')?.getAttribute('aria-label')).toBe('Requester lookup unavailable');
  });

  it('says a lookup the gateway refused in plain words, not as transport text (QA MINOR 8)', async () => {
    setFlags(false, false);
    fetchQuery.mockReturnValue({
      toPromise: async () => Promise.reject(new Error('Relay fetch failed: 502 Bad Gateway')),
    });

    await show();

    expect(container.querySelector('output')?.getAttribute('aria-label')).toMatch(/^The request did not go through\./);
  });
});
