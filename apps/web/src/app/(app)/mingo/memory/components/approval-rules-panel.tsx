'use client';

import { Button, PageError, StackedRowsPanel } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import {
  type ApprovalRule,
  approvalRulesQueryKey,
  disableApprovalRule,
  fetchApprovalRules,
} from '../api/approval-rules-api';
import { useMemoryQueryRecovery } from '../hooks/use-memory-query-recovery';
import { toolNameInWords } from '../utils/memory-presentation';

/** Rows the list draws while it is read: a workspace usually approves a few tools. */
const APPROVAL_RULES_SKELETON_ROWS = 2;

export function ApprovalRulesPanel() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  // Disabling a standing approval is a Mingo write (`disableToolApprovalRule`, Manage on Mingo, RBAC).
  const manage = usePermissionRequirement('MINGO_MANAGE');
  const recovery = useMemoryQueryRecovery();
  const rules = useQuery({
    queryKey: approvalRulesQueryKey,
    queryFn: ({ signal }) => fetchApprovalRules(signal),
    ...recovery,
  });
  const active = rules.isError ? [] : (rules.data ?? []);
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
      {rules.isError ? (
        <PageError message="Couldn't load approval rules." onRetry={() => void rules.refetch()} />
      ) : rules.isSuccess && active.length === 0 ? (
        <p className="text-ods-text-secondary text-h6">No active approval rules.</p>
      ) : (
        <StackedRowsPanel
          listItems
          loading={rules.isPending}
          loadingRows={APPROVAL_RULES_SKELETON_ROWS}
          rows={active.map(rule => {
            // The backend's label; a blank one falls back to the technical name in words.
            const tool = rule.toolTitle.trim() || toolNameInWords(rule.toolName);
            const customer = rule.organization.name;
            return {
              id: rule.id,
              columns: [
                {
                  key: 'rule',
                  wrap: true,
                  value: tool,
                  label: `${customer} · ${rule.scope === 'SESSION' ? 'This chat only' : 'Always approve'}`,
                },
                {
                  key: 'disable',
                  width: 'shrink-0',
                  align: 'right',
                  content: (
                    <RequirementTooltip requires={manage}>
                      <Button
                        type="button"
                        variant="outline"
                        size="compact"
                        disabled={disable.isPending || isUnmet(manage)}
                        aria-label={`Disable approval for ${tool} at ${customer}`}
                        onClick={() => disable.mutate(rule.id)}
                      >
                        Disable
                      </Button>
                    </RequirementTooltip>
                  ),
                },
              ],
            };
          })}
        />
      )}
    </section>
  );
}
