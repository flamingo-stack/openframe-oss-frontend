'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import type { ApprovalInputEditorProps } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { RadioGroupBlock, Textarea, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useQuery } from '@tanstack/react-query';
import { useLayoutEffect, useMemo, useState } from 'react';
import { isAccessRefusal } from '@/lib/access';
import { formatCount } from '@/lib/format-number';
import { pluralize } from '@/lib/pluralize';
import { toGlobalId } from '@/lib/relay-id';
import type { MemoryKind, MemoryScopeKind } from '../api/memory-api';
import {
  fetchRememberApprovalPreview,
  memoryChatQueryKeys,
  type RememberApprovalDraft,
  type RememberApprovalPreview,
} from '../api/memory-chat-api';
import { MemoryCustomersPicker } from '../components/memory-customers-picker';
import { isMemoryScopeKind, rememberDraftTextError, SCOPE_AUDIENCE, scopeLabel } from '../utils/memory-presentation';
import { rememberProposalOf } from './memory-tool-calls';
import { RememberConflictPreview } from './remember-conflict-preview';
import { ReplacedWording } from './replaced-wording';
import { replacementTarget } from './replacement-target';

/** The backend refuses a remember longer than this (`RememberConversationMemoryRuleToolCallArguments`). */
const MAX_TEXT_LENGTH = 4000;
const PREVIEW_DELAY_MS = 400;
const PREVIEW_STALE_MS = 5 * 60 * 1000;
const SCOPES = ['SESSION', 'PERSONAL', 'CUSTOMER', 'TENANT'] as const;

const KIND_OPTIONS = [
  { value: 'RULE', label: 'Rule', description: 'Loaded into every chat it belongs to' },
  { value: 'NOTE', label: 'Note', description: 'Recalled when it is relevant, kept for a while' },
] satisfies { value: MemoryKind; label: string; description: string }[];

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');
}

function canRetryRememberPreview(data: RememberApprovalPreview | null | undefined, error: Error | null): boolean {
  if (data?.conflictStatus === 'LIMIT_EXCEEDED') return false;
  return data !== null && !isAccessRefusal(error) && !rememberDraftTextError(error);
}

function validateRememberText(text: string): string | undefined {
  if (!text) return 'Write what Mingo should keep';
  if (text.length > MAX_TEXT_LENGTH) return `At most ${MAX_TEXT_LENGTH} characters`;
  return undefined;
}

function useRememberPreview(
  approvalRequestId: string,
  toolExecutionRequestId: string,
  draft: RememberApprovalDraft | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: memoryChatQueryKeys.rememberPreview(approvalRequestId, toolExecutionRequestId, draft),
    queryFn: ({ signal }) => fetchRememberApprovalPreview(approvalRequestId, toolExecutionRequestId, draft, signal),
    enabled,
    staleTime: draft ? PREVIEW_STALE_MS : Infinity,
    refetchOnWindowFocus: query => Boolean(draft) && canRetryRememberPreview(query.state.data, query.state.error),
    retry: false,
  });
}

function displayableRulePreview(preview: RememberApprovalPreview | null | undefined) {
  if (preview?.conflictStatus === 'REPLACEMENT' && !replacementTarget(preview)) {
    return { ...preview, conflictStatus: 'BLOCKED' as const };
  }
  if (preview?.conflictStatus !== 'CONFLICT') return preview;
  const unresolved =
    preview.conflicts.length === 0 || preview.conflicts.some(rule => rule.effectiveRule === 'UNDETERMINED');
  return unresolved ? { ...preview, conflictStatus: 'BLOCKED' as const } : preview;
}

function approvablePreviewId(preview: RememberApprovalPreview | null | undefined): string | null {
  switch (preview?.conflictStatus) {
    case 'CLEAR':
    case 'CONFLICT':
    case 'REPLACEMENT':
      return preview.previewId;
    default:
      return null;
  }
}

/**
 * The rules a chat loads once the proposed rule is kept. A note costs the rule budget nothing, so it is for a rule
 * only; the line holds its place while the preview is read, so the choices under it do not move when it lands.
 */
function RememberBudget({ data, checking }: { data?: RememberApprovalPreview | null; checking: boolean }) {
  const loading = useLoadingScope() || checking;
  if (loading) return <TextLineSkeleton type="h6" className="w-3/4" />;
  if (!data) return null;
  const overBudget = data.estimatedTokens > data.maxTokens;
  return (
    <p className={cn('text-h6', overBudget ? 'text-ods-warning' : 'text-ods-text-secondary')}>
      Once kept: {pluralize(data.ruleCount, 'rule')} · about {formatCount(data.estimatedTokens)} of{' '}
      {formatCount(data.maxTokens)} rule tokens
      {overBudget ? ' · over the budget, so a chat may not load every rule' : ''}
    </p>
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
  const localTextError = validateRememberText(trimmed);
  const changedCustomers = isCustomer && !sameIds(customerIds, proposal.customerIds);
  const changed = trimmed !== proposal.text || kind !== proposal.kind || scope !== proposal.scope || changedCustomers;
  const customerMissing = isCustomer && customerIds.length === 0;
  const validDraft = !localTextError && !customerMissing;
  const isRule = kind === 'RULE';
  const organizationKey = isCustomer ? [...customerIds].sort().join('\n') : '';
  const draft = useMemo((): RememberApprovalDraft => {
    const organizationIds = organizationKey
      ? organizationKey.split('\n').map(id => toGlobalId('Organization', id))
      : [];
    return {
      text: trimmed,
      kind,
      scope: organizationIds.length > 0 ? { kind: scope, organizationIds } : { kind: scope },
    };
  }, [trimmed, kind, scope, organizationKey]);
  const settledDraft = useDebounce(draft, PREVIEW_DELAY_MS);
  const draftSettled = settledDraft === draft;
  const canCheck = validDraft && !disabled && (!isRule || draftSettled);
  const preview = useRememberPreview(
    approvalRequestId,
    call.toolExecutionRequestId,
    isRule ? draft : undefined,
    canCheck,
  );
  const checking = isRule && validDraft && (!draftSettled || preview.isPending || preview.isFetching);
  const draftTextError = isRule && !checking ? rememberDraftTextError(preview.error) : undefined;
  const textError = localTextError ?? draftTextError;
  const rulePreview = checking || preview.isError ? null : displayableRulePreview(preview.data);
  const previewId = isRule ? approvablePreviewId(rulePreview) : null;
  const canRetry = canCheck && canRetryRememberPreview(preview.data, preview.error);
  const showConflictPreview = isRule && validDraft && !draftTextError;

  // Before paint: Approve must not stay enabled for a frame with the previous draft's preview.
  useLayoutEffect(() => {
    const ready = validDraft && (!isRule || Boolean(previewId));
    if (!ready) {
      onChange({ ready: false });
      return;
    }
    const keepOriginalNote = !changed && !isRule;
    if (keepOriginalNote) {
      onChange({ ready: true });
      return;
    }
    const remember = previewId ? { ...draft, previewId } : draft;
    onChange({ ready: true, input: { remember } });
  }, [validDraft, changed, isRule, draft, previewId, onChange]);

  return (
    <div className="grid grid-cols-1 gap-[var(--spacing-system-s)]">
      <Textarea
        label="What Mingo keeps"
        labelVariant="large"
        rows={3}
        value={text}
        onChange={event => setText(event.target.value)}
        disabled={disabled}
        invalid={Boolean(textError)}
        error={textError}
      />
      {isRule && <RememberBudget data={rulePreview} checking={checking} />}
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
      <div aria-live="polite" data-loading-optional className="empty:sr-only">
        {showConflictPreview && (
          <RememberConflictPreview
            preview={rulePreview}
            checking={checking}
            proposedScope={scope}
            onRetry={canRetry ? () => void preview.refetch() : undefined}
          />
        )}
        {!isRule && <ReplacedWording previousText={preview.data?.previousText} />}
      </div>
    </div>
  );
}
