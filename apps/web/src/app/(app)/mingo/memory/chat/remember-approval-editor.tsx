'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import type { ApprovalInputEditorProps } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { RadioGroupBlock, Textarea } from '@flamingo-stack/openframe-frontend-core/components/ui';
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

/**
 * What keeping the proposed rule changes: the wording it replaces, and the rules a chat loads once it is kept. Read for
 * Mingo's proposal; a note costs the rule budget nothing, so the budget line is for a rule only.
 */
function RememberPreview({
  approvalRequestId,
  toolExecutionRequestId,
  kind,
}: {
  approvalRequestId: string;
  toolExecutionRequestId: string;
  kind: MemoryKind;
}) {
  const preview = useQuery({
    queryKey: memoryChatQueryKeys.rememberPreview(approvalRequestId, toolExecutionRequestId),
    queryFn: ({ signal }) => fetchRememberApprovalPreview(approvalRequestId, toolExecutionRequestId, signal),
    staleTime: Infinity,
  });
  const data = preview.data;
  // The budget line holds its place while the preview is read, so the choices under it do not move when it lands.
  if (!data) return preview.isPending && kind === 'RULE' ? <TextLineSkeleton type="h6" className="w-3/4" /> : null;
  const overBudget = data.estimatedTokens > data.maxTokens;
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xxs)] text-h6">
      {data.previousText && (
        <>
          <p className="text-ods-text-secondary">Replaces the rule&apos;s current wording</p>
          <p className="whitespace-pre-wrap break-words text-ods-text-primary">{data.previousText}</p>
        </>
      )}
      {kind === 'RULE' && (
        <p className={overBudget ? 'text-ods-warning' : 'text-ods-text-secondary'}>
          Once kept: {formatCount(data.ruleCount)} {data.ruleCount === 1 ? 'rule' : 'rules'} · about{' '}
          {formatCount(data.estimatedTokens)} of {formatCount(data.maxTokens)} rule tokens
          {overBudget ? ' · over the budget, so a chat may not load every rule' : ''}
        </p>
      )}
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
  const tooLong = text.length > MAX_TEXT_LENGTH;
  const changedCustomers = isCustomer && !sameIds(customerIds, proposal.customerIds);
  const changed = text !== proposal.text || kind !== proposal.kind || scope !== proposal.scope || changedCustomers;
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
      <RememberPreview
        approvalRequestId={approvalRequestId}
        toolExecutionRequestId={call.toolExecutionRequestId}
        kind={kind}
      />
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
    </div>
  );
}
