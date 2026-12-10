'use client';

import type { ApprovalInputEditorProps } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { RadioGroupBlock, Textarea } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useEffect, useState } from 'react';
import type { MemoryKind, MemoryScopeKind } from '../api/memory-api';
import { scopeLabel } from '../utils/memory-presentation';

/** The backend refuses a remember longer than this (`RememberConversationMemoryRuleToolCallArguments`). */
const MAX_TEXT_LENGTH = 4000;

const KIND_OPTIONS = [
  { value: 'RULE', label: 'Rule', description: 'Loaded into every chat it belongs to' },
  { value: 'NOTE', label: 'Note', description: 'Recalled when it is relevant, kept for a while' },
] satisfies { value: MemoryKind; label: string; description: string }[];

const SCOPE_REACH: Record<MemoryScopeKind, string> = {
  SESSION: 'Only this chat',
  PERSONAL: 'Only you, in every chat you open',
  CUSTOMER: 'Every technician, in chats about this customer',
  TENANT: 'Every technician, in every chat',
};

interface RememberArguments {
  text: string;
  kind: MemoryKind;
  scope: MemoryScopeKind;
  customerId: string | null;
}

function isScope(value: unknown): value is MemoryScopeKind {
  return value === 'SESSION' || value === 'PERSONAL' || value === 'CUSTOMER' || value === 'TENANT';
}

/** What Mingo proposed, from the call's arguments (`text`, `visibility`, `customerId`, `approvedKind`). */
function proposalOf(args: Record<string, unknown> | null | undefined): RememberArguments {
  const scope = isScope(args?.visibility) ? args.visibility : 'PERSONAL';
  return {
    text: typeof args?.text === 'string' ? args.text : '',
    kind: args?.approvedKind === 'NOTE' ? 'NOTE' : 'RULE',
    scope,
    customerId: typeof args?.customerId === 'string' && args.customerId ? args.customerId : null,
  };
}

/**
 * A rule or note Mingo asks to keep, editable before it is approved: the wording, rule or note, and who recalls it. A
 * customer layer is offered only for the customer Mingo named. Nothing changed sends nothing (the backend keeps the
 * proposal); a change goes out as `{ text, kind, scope: { kind, customerId? } }`.
 */
export function RememberApprovalEditor({ call, disabled, onChange }: ApprovalInputEditorProps) {
  const proposal = proposalOf(call.toolCallArguments);
  const [text, setText] = useState(proposal.text);
  const [kind, setKind] = useState<MemoryKind>(proposal.kind);
  const [scope, setScope] = useState<MemoryScopeKind>(proposal.scope);

  const trimmed = text.trim();
  const tooLong = text.length > MAX_TEXT_LENGTH;
  const changed = text !== proposal.text || kind !== proposal.kind || scope !== proposal.scope;
  const customerId = scope === 'CUSTOMER' ? proposal.customerId : null;
  useEffect(() => {
    if (!trimmed || tooLong) {
      onChange({ ready: false });
      return;
    }
    if (!changed) {
      onChange({ ready: true });
      return;
    }
    onChange({
      ready: true,
      input: { text: trimmed, kind, scope: customerId ? { kind: scope, customerId } : { kind: scope } },
    });
  }, [trimmed, tooLong, changed, kind, scope, customerId, onChange]);

  const scopes: MemoryScopeKind[] = proposal.customerId
    ? ['SESSION', 'PERSONAL', 'CUSTOMER', 'TENANT']
    : ['SESSION', 'PERSONAL', 'TENANT'];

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
          if (isScope(value)) setScope(value);
        }}
        options={scopes.map(option => ({
          value: option,
          label: scopeLabel(option),
          description: SCOPE_REACH[option],
        }))}
        variant="grouped"
        disabled={disabled}
        aria-label="Who recalls it"
      />
    </div>
  );
}
