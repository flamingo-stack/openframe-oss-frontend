'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { InfoCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useQuery } from '@tanstack/react-query';
import { fetchMemoryEntries, type MemoryEntriesPage, memoryQueryKeys } from '../api/memory-api';

/** The ai-agent's cap on the rules a chat loads, in tokens (brief 5.1). */
const RULES_TOKEN_CAP = 2000;

/** The most rules one answer counts: the token sum covers them, the count is the server's own. */
const SUMMARY_PAGE = 100;

function summarize(page: MemoryEntriesPage | undefined) {
  if (!page) return null;
  const tokens = page.entries.reduce((sum, entry) => sum + (entry.tokenEstimate ?? 0), 0);
  return { count: page.filteredCount, tokens };
}

function rulesPhrase(count: number, who: string) {
  return `${count} ${who} ${count === 1 ? 'rule' : 'rules'}`;
}

async function fetchLoadedRules(organizationId: string | null, signal: AbortSignal) {
  const page = { first: SUMMARY_PAGE, after: null, last: null, before: null };
  const [tenant, customer] = await Promise.all([
    fetchMemoryEntries({ kinds: ['RULE'], statuses: ['ACTIVE'], scope: 'TENANT' }, page, SUMMARY_PAGE, signal),
    organizationId
      ? fetchMemoryEntries(
          { kinds: ['RULE'], statuses: ['ACTIVE'], scope: 'CUSTOMER', organizationId },
          page,
          SUMMARY_PAGE,
          signal,
        )
      : Promise.resolve(undefined),
  ]);
  return { tenant: summarize(tenant), customer: summarize(customer) };
}

/**
 * What Mingo loads into every chat (brief 5.1): the workspace's rules, and on a customer's page that customer's, with
 * their token estimate against the cap. Personal rules and notes are said in words: the first load for their owner only,
 * the second are searched when a chat needs them.
 */
export function LoadedRulesBanner({
  organization,
  enabled = true,
}: {
  organization?: { id: string; name: string | null };
  enabled?: boolean;
}) {
  const scopeLoading = useLoadingScope();
  const organizationId = organization?.id ?? null;
  const { data, isLoading } = useQuery({
    queryKey: [...memoryQueryKeys.all, 'loaded-rules', organizationId],
    queryFn: ({ signal }) => fetchLoadedRules(organizationId, signal),
    enabled,
  });

  const parts = data
    ? [
        rulesPhrase(data.tenant?.count ?? 0, 'workspace'),
        ...(data.customer ? [rulesPhrase(data.customer.count, organization?.name ?? 'customer')] : []),
      ]
    : [];
  const tokens = (data?.tenant?.tokens ?? 0) + (data?.customer?.tokens ?? 0);

  return (
    <div className="flex items-center gap-[var(--spacing-system-s)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-s)]">
      <InfoCircleIcon className="size-6 shrink-0 text-ods-text-secondary" />
      <div className="flex min-w-0 flex-1 flex-col">
        {scopeLoading || isLoading || !enabled ? (
          <TextLineSkeleton type="h4" as="span" className="w-72 max-w-full" />
        ) : (
          <p className="text-ods-text-primary text-h4">
            {data
              ? `Loaded into every chat${organization ? ' about this customer' : ''}: ${parts.join(' and ')}, about ${tokens.toLocaleString()} of ${RULES_TOKEN_CAP.toLocaleString()} tokens`
              : 'Rules are loaded into every chat they apply to'}
          </p>
        )}
        <p className="text-ods-text-secondary text-h6">
          Personal rules load for their owner only. Notes are not loaded: Mingo searches them when a chat needs them.
        </p>
      </div>
    </div>
  );
}
