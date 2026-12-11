'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { InfoCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useQuery } from '@tanstack/react-query';
import { formatCount } from '@/lib/format-number';
import { memoryQueryKeys } from '../api/memory-api';
import { fetchLoadedRulesSummary } from '../api/memory-loaded-rules-api';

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
    queryKey: memoryQueryKeys.loadedRules(organizationId),
    queryFn: ({ signal }) => fetchLoadedRulesSummary(organizationId, signal),
    enabled,
  });

  return (
    <div className="flex items-center gap-[var(--spacing-system-s)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-s)]">
      <InfoCircleIcon className="size-6 shrink-0 text-ods-text-secondary" />
      <div className="flex min-w-0 flex-1 flex-col">
        {scopeLoading || isLoading || !enabled ? (
          <TextLineSkeleton type="h4" as="span" className="w-72 max-w-full" />
        ) : (
          <p className="text-ods-text-primary text-h4">
            {data
              ? `Loaded into every chat${organization ? ' about this customer' : ''}: ${formatCount(data.ruleCount)} ${data.ruleCount === 1 ? 'rule' : 'rules'}, about ${formatCount(data.estimatedTokens)} of ${formatCount(data.maxTokens)} tokens`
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
