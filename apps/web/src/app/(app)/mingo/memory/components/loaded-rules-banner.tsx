'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { ProgressBar, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useQuery } from '@tanstack/react-query';
import { formatCount } from '@/lib/format-number';
import { pluralize } from '@/lib/pluralize';
import { memoryQueryKeys } from '../api/memory-api';
import { fetchLoadedRulesSummary, type LoadedRulesSummary } from '../api/memory-loaded-rules-api';
import { useMemoryQueryRecovery } from '../hooks/use-memory-query-recovery';

type SummaryOrganization = { id: string; name: string | null };

function loadedRulesLabel(summary: LoadedRulesSummary, organization?: SummaryOrganization): string {
  const workspaceRules = pluralize(summary.workspaceRuleCount, 'workspace rule');
  if (!organization) return `${workspaceRules} loaded into every chat`;

  const customerName = organization.name?.trim() || 'customer';
  const customerRules = pluralize(summary.customerRuleCount, `${customerName} rule`);
  return `${workspaceRules} + ${customerRules} loaded into every chat about this customer`;
}

/**
 * What Mingo loads into every chat (brief 5.1): the workspace's rules, and on a customer's page that customer's, with
 * their token estimate against the cap. Personal rules and notes are said in words: the first load for their owner only,
 * the second are searched when a chat needs them.
 */
export function LoadedRulesBanner({
  organization,
  enabled = true,
  prefix,
}: {
  organization?: SummaryOrganization;
  enabled?: boolean;
  prefix?: string;
}) {
  const scopeLoading = useLoadingScope();
  const organizationId = organization?.id ?? null;
  const recovery = useMemoryQueryRecovery(prefix);
  const { data, isLoading } = useQuery({
    queryKey: memoryQueryKeys.loadedRules(organizationId),
    queryFn: ({ signal }) => fetchLoadedRulesSummary(organizationId, signal),
    enabled,
    ...recovery,
  });

  const ready = !(scopeLoading || isLoading || !enabled);
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <div className="flex items-baseline justify-between gap-[var(--spacing-system-s)]">
        {ready ? (
          <p className="text-ods-text-primary text-h6">
            {data ? loadedRulesLabel(data, organization) : 'Rules are loaded into every chat they apply to'}
          </p>
        ) : (
          <TextLineSkeleton type="h6" as="span" className="w-56 max-w-full" />
        )}
        {ready && data ? (
          <p className="shrink-0 text-ods-text-secondary text-h6">
            ~{formatCount(data.estimatedTokens)} of {formatCount(data.maxTokens)} tokens
          </p>
        ) : null}
      </div>
      <ProgressBar
        progress={ready && data ? Math.min(100, (data.estimatedTokens / Math.max(1, data.maxTokens)) * 100) : 0}
        height={6}
        mobileHeight={6}
      />
      <p className="text-ods-text-secondary text-h6">
        Personal rules load for their owner only. Notes are not loaded: Mingo searches them when a chat needs them.
      </p>
    </div>
  );
}
