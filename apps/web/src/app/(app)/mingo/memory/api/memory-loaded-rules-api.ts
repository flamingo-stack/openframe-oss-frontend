import { filterInput, type MemoryEntry, type MemoryFilter, memoryGraphql } from './memory-api';

/** What the "Loaded into every chat" banner counts: the active rules of a layer and their token estimate. */

const LOADED_RULES_QUERY = `
  query MingoMemoryLoadedRules($filter: MingoMemoryFilterInput!, $first: Int) {
    mingoMemoryEntries(filter: $filter, first: $first) {
      filteredCount
      edges { node { tokenEstimate } }
    }
  }
`;

/** The most rules one summary sums the tokens of: the rules a chat loads are capped far below it, in tokens. */
const LOADED_RULES_PAGE = 100;

export interface LoadedRulesSummary {
  count: number;
  tokens: number;
}

/** How many active rules a layer holds and their token estimate: the count only, not the rows (no total on the API). */
export async function fetchLoadedRulesSummary(
  filter: Pick<MemoryFilter, 'scope' | 'organizationId'>,
  signal?: AbortSignal,
): Promise<LoadedRulesSummary> {
  const data = await memoryGraphql<{
    mingoMemoryEntries: { edges: { node: Pick<MemoryEntry, 'tokenEstimate'> }[]; filteredCount: number };
  }>(
    LOADED_RULES_QUERY,
    { filter: filterInput({ ...filter, kinds: ['RULE'], statuses: ['ACTIVE'] }), first: LOADED_RULES_PAGE },
    signal,
  );
  const { edges, filteredCount } = data.mingoMemoryEntries;
  return { count: filteredCount, tokens: edges.reduce((sum, edge) => sum + (edge.node.tokenEstimate ?? 0), 0) };
}
