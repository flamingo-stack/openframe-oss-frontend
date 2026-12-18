'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import type { ApprovalInputEditorProps } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { RadioGroupBlock, Textarea, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { formatCount } from '@/lib/format-number';
import { toGlobalId } from '@/lib/relay-id';
import type { MemoryKind, MemoryScopeKind } from '../api/memory-api';
import { fetchRememberApprovalPreview, memoryChatQueryKeys } from '../api/memory-chat-api';
import { MemoryCustomersPicker } from '../components/memory-customers-picker';
import { isMemoryScopeKind, SCOPE_AUDIENCE, scopeLabel } from '../utils/memory-presentation';
import { rememberProposalOf } from './memory-tool-calls';

/** The backend refuses a remember longer than this (`RememberConversationMemoryRuleToolCallArguments`). */
const MAX_TEXT_LENGTH = 4000;
const SCOPES = ['SESSION', 'PERSONAL', 'CUSTOMER', 'TENANT'] as const;

const KIND_OPTIONS = [
  { value: 'RULE', label: 'Rule', description: 'Loaded into every chat it belongs to' },
  { value: 'NOTE', label: 'Note', description: 'Recalled when it is relevant, kept for a while' },
] satisfies { value: MemoryKind; label: string; description: string }[];

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');
}

function useRememberPreview(approvalRequestId: string, toolExecutionRequestId: string) {
  return useQuery({
    queryKey: memoryChatQueryKeys.rememberPreview(approvalRequestId, toolExecutionRequestId),
    queryFn: ({ signal }) => fetchRememberApprovalPreview(approvalRequestId, toolExecutionRequestId, signal),
    staleTime: Infinity,
  });
}

/**
 * The rules a chat loads once the proposed rule is kept. A note costs the rule budget nothing, so it is for a rule
 * only; the line holds its place while the preview is read, so the choices under it do not move when it lands.
 */
function RememberBudget({
  approvalRequestId,
  toolExecutionRequestId,
}: {
  approvalRequestId: string;
  toolExecutionRequestId: string;
}) {
  const preview = useRememberPreview(approvalRequestId, toolExecutionRequestId);
  const loading = useLoadingScope() || preview.isPending;
  if (loading) return <TextLineSkeleton type="h6" className="w-3/4" />;
  const data = preview.data;
  if (!data) return null;
  const overBudget = data.estimatedTokens > data.maxTokens;
  return (
    <p className={cn('text-h6', overBudget ? 'text-ods-warning' : 'text-ods-text-secondary')}>
      Once kept: {formatCount(data.ruleCount)} {data.ruleCount === 1 ? 'rule' : 'rules'} · about{' '}
      {formatCount(data.estimatedTokens)} of {formatCount(data.maxTokens)} rule tokens
      {overBudget ? ' · over the budget, so a chat may not load every rule' : ''}
    </p>
  );
}

/**
 * The wording the proposed rule replaces. Nothing in Mingo's proposal says whether it replaces one, so there is no
 * place to hold for it: it comes last, where its arrival moves none of the fields above it.
 */
function ReplacedWording({
  approvalRequestId,
  toolExecutionRequestId,
}: {
  approvalRequestId: string;
  toolExecutionRequestId: string;
}) {
  const previousText = useRememberPreview(approvalRequestId, toolExecutionRequestId).data?.previousText;
  if (!previousText) return null;
  return (
    <div data-loading-optional className="flex flex-col gap-[var(--spacing-system-xxs)] text-h6">
      <p className="text-ods-text-secondary">Replaces the rule&apos;s current wording</p>
      <p className="whitespace-pre-wrap break-words text-ods-text-primary">{previousText}</p>
    </div>
  );
}

export function RememberApprovalEditor({ approvalRequestId, call, disabled, onChange }: ApprovalInputEditorProps) {
  const proposal = rememberProposalOf(call.toolCallArguments);
  const [text, setText] = useState(proposal.text);
  const [kind, setKind] = useState<MemoryKind>(proposal.kind);
  const [scope, setScope] = useState<MemoryScopeKind>(proposal.scope);
  const [customerIds, setCustomerIds] = useState<string[]>(proposal.customerIds);
  const isCustomer = scope === 'CUSTOMER';

  const trimmed = text.trim();
  const tooLong = trimmed.length > MAX_TEXT_LENGTH;
  const changedCustomers = isCustomer && !sameIds(customerIds, proposal.customerIds);
  const changed = trimmed !== proposal.text || kind !== proposal.kind || scope !== proposal.scope || changedCustomers;
  const customerMissing = isCustomer && customerIds.length === 0;
  const organizationKey = isCustomer ? [...customerIds].sort().join('\n') : '';
  useEffect(() => {
    if (!trimmed || tooLong || customerMissing) {
      onChange({ ready: false });
      return;
    }
    if (!changed) {
      onChange({ ready: true });
      return;
    }
    const organizationIds = organizationKey
      ? organizationKey.split('\n').map(id => toGlobalId('Organization', id))
      : [];
    onChange({
      ready: true,
      input: {
        remember: {
          text: trimmed,
          kind,
          scope: organizationIds.length > 0 ? { kind: scope, organizationIds } : { kind: scope },
        },
      },
    });
  }, [trimmed, tooLong, customerMissing, changed, kind, scope, organizationKey, onChange]);

  return (
    <div className="flex flex-col gap-[var(--spacing-system-s)]">
      <Textarea
        label="What Mingo keeps"
        labelVariant="large"
        rows={3}
        value={text}
        onChange={event => setText(event.target.value)}
        disabled={disabled}
        invalid={!trimmed || tooLong}
        error={
          !trimmed ? 'Write what Mingo should keep' : tooLong ? `At most ${MAX_TEXT_LENGTH} characters` : undefined
        }
      />
      {kind === 'RULE' && (
        <RememberBudget approvalRequestId={approvalRequestId} toolExecutionRequestId={call.toolExecutionRequestId} />
      )}
      <RadioGroupBlock
        name={`remember-kind-${call.toolExecutionRequestId}`}
        value={kind}
        onValueChange={value => setKind(value === 'NOTE' ? 'NOTE' : 'RULE')}
        options={KIND_OPTIONS}
        variant="grouped"
        orientation="horizontal"
        disabled={disabled}
        aria-label="Rule or note"
      />
      <RadioGroupBlock
        name={`remember-scope-${call.toolExecutionRequestId}`}
        value={scope}
        onValueChange={value => {
          if (isMemoryScopeKind(value)) setScope(value);
        }}
        options={SCOPES.map(option => ({
          value: option,
          label: scopeLabel(option),
          description: SCOPE_AUDIENCE[option],
        }))}
        variant="grouped"
        disabled={disabled}
        aria-label="Who recalls it"
      />
      {isCustomer && (
        <MemoryCustomersPicker
          value={customerIds}
          onChange={setCustomerIds}
          disabled={disabled}
          invalid={customerMissing}
          error={customerMissing ? 'Pick at least one customer' : undefined}
        />
      )}
      <ReplacedWording approvalRequestId={approvalRequestId} toolExecutionRequestId={call.toolExecutionRequestId} />
    </div>
  );
}
