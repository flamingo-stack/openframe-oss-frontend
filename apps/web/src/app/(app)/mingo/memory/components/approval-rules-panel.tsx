'use client';

import { Button, PageError } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { rawIdOfType } from '@/lib/relay-id';
import {
  type ApprovalRule,
  approvalRulesQueryKey,
  disableApprovalRule,
  fetchApprovalRules,
} from '../api/approval-rules-api';
import { useMemoryCustomerNames } from '../hooks/use-memory-customer-names';

function toolLabel(name: string) {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function ApprovalRulesPanel() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const rules = useQuery({
    queryKey: approvalRulesQueryKey,
    queryFn: ({ signal }) => fetchApprovalRules(signal),
  });
  const active = rules.isError ? [] : (rules.data?.filter(rule => rule.enabled) ?? []);
  const names = useMemoryCustomerNames(
    active.map(rule => rule.customerId),
    active.length > 0,
  );
  const disable = useMutation({
    mutationFn: disableApprovalRule,
    onSuccess: (_, id) => {
      queryClient.setQueryData<ApprovalRule[]>(approvalRulesQueryKey, current =>
        current?.filter(rule => rule.id !== id),
      );
      void queryClient.invalidateQueries({ queryKey: approvalRulesQueryKey });
      toast({ title: 'Approval rule disabled', variant: 'success' });
    },
    onError: (error: Error) =>
      toast({ title: "Couldn't disable the approval rule", description: error.message, variant: 'destructive' }),
  });

  return (
    <section aria-labelledby="memory-approval-rules" className="flex flex-col gap-[var(--spacing-system-s)]">
      <h2 id="memory-approval-rules" className="text-h3">
        Approval rules
      </h2>
      {rules.isPending && (
        <p role="status" className="text-ods-text-secondary text-h6">
          Loading approval rules…
        </p>
      )}
      {rules.isError && <PageError message="Couldn't load approval rules." onRetry={() => void rules.refetch()} />}
      {rules.isSuccess && active.length === 0 && (
        <p className="text-ods-text-secondary text-h6">No active approval rules.</p>
      )}
      {active.length > 0 && (
        <ul className="flex flex-col gap-[var(--spacing-system-xs)]">
          {active.map(rule => {
            const tool = toolLabel(rule.toolName);
            const customer = names.get(rawIdOfType('Organization', rule.customerId)) ?? 'Selected customer';
            return (
              <li key={rule.id} className="flex items-start justify-between gap-[var(--spacing-system-xs)]">
                <div className="min-w-0 break-words">
                  <p className="text-h4">{tool}</p>
                  <p className="text-ods-text-secondary text-h6">
                    {customer} · {rule.scope === 'SESSION' ? 'This chat only' : 'Always approve'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="compact"
                  disabled={disable.isPending}
                  aria-label={`Disable approval for ${tool} at ${customer}`}
                  onClick={() => disable.mutate(rule.id)}
                >
                  Disable
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
