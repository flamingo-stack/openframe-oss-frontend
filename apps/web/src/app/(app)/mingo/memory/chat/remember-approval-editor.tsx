'use client';

import type { ApprovalInputEditorProps } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { Autocomplete, RadioGroupBlock, Textarea } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect, useState } from 'react';
import { useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { rawIdOfType, toGlobalId } from '@/lib/relay-id';
import type { MemoryKind, MemoryScopeKind } from '../api/memory-api';
import { useMemoryCustomerNames } from '../hooks/use-memory-customer-names';
import { isMemoryScopeKind, SCOPE_AUDIENCE, scopeLabel } from '../utils/memory-presentation';

/** The backend refuses a remember longer than this (`RememberConversationMemoryRuleToolCallArguments`). */
const MAX_TEXT_LENGTH = 4000;
const SCOPES = ['SESSION', 'PERSONAL', 'CUSTOMER', 'TENANT'] as const;

const KIND_OPTIONS = [
  { value: 'RULE', label: 'Rule', description: 'Loaded into every chat it belongs to' },
  { value: 'NOTE', label: 'Note', description: 'Recalled when it is relevant, kept for a while' },
] satisfies { value: MemoryKind; label: string; description: string }[];

interface RememberArguments {
  text: string;
  kind: MemoryKind;
  scope: MemoryScopeKind;
  customerId: string | null;
}

function proposalOf(args: Record<string, unknown> | null | undefined): RememberArguments {
  const customerId = typeof args?.customerId === 'string' && args.customerId ? args.customerId : null;
  const scope = isMemoryScopeKind(args?.visibility) ? args.visibility : 'PERSONAL';
  const kind = args?.approvedKind ?? args?.proposedKind;
  return {
    text: typeof args?.text === 'string' ? args.text : '',
    kind: kind === 'NOTE' ? 'NOTE' : 'RULE',
    scope,
    customerId,
  };
}

export function RememberApprovalEditor({ call, disabled, onChange }: ApprovalInputEditorProps) {
  const proposal = proposalOf(call.toolCallArguments);
  const proposedCustomerId = proposal.customerId && rawIdOfType('Organization', proposal.customerId);
  const [text, setText] = useState(proposal.text);
  const [kind, setKind] = useState<MemoryKind>(proposal.kind);
  const [scope, setScope] = useState<MemoryScopeKind>(proposal.scope);
  const [pickedCustomerId, setPickedCustomerId] = useState(proposedCustomerId);
  const [customerSearch, setCustomerSearch] = useState('');
  const search = useDebounce(customerSearch, 300);
  const isCustomer = scope === 'CUSTOMER';
  const { options, isLoading } = useOrganizationOptions(search, isCustomer);
  const names = useMemoryCustomerNames(pickedCustomerId ? [pickedCustomerId] : [], isCustomer);

  const trimmed = text.trim();
  const tooLong = text.length > MAX_TEXT_LENGTH;
  const changedCustomer = isCustomer && pickedCustomerId !== proposedCustomerId;
  const changed = text !== proposal.text || kind !== proposal.kind || scope !== proposal.scope || changedCustomer;
  const customerMissing = isCustomer && !pickedCustomerId;
  const customerId =
    isCustomer && pickedCustomerId
      ? changedCustomer
        ? toGlobalId('Organization', pickedCustomerId)
        : proposal.customerId
      : null;
  useEffect(() => {
    if (!trimmed || tooLong || customerMissing) {
      onChange({ ready: false });
      return;
    }
    if (!changed) {
      onChange({ ready: true });
      return;
    }
    onChange({
      ready: true,
      input: {
        remember: {
          text: trimmed,
          kind,
          scope: customerId ? { kind: scope, organizationIds: [customerId] } : { kind: scope },
        },
      },
    });
  }, [trimmed, tooLong, customerMissing, changed, kind, scope, customerId, onChange]);

  const selectedCustomer = pickedCustomerId
    ? { value: pickedCustomerId, label: names.get(pickedCustomerId) ?? 'Selected customer' }
    : null;
  const customerOptions =
    selectedCustomer && !options.some(option => option.value === selectedCustomer.value)
      ? [selectedCustomer, ...options]
      : options;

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
        <Autocomplete
          label="Customer"
          labelVariant="large"
          options={customerOptions}
          value={pickedCustomerId}
          onChange={setPickedCustomerId}
          onInputChange={setCustomerSearch}
          disableClientFilter
          loading={isLoading}
          placeholder="Pick a customer"
          disabled={disabled}
          invalid={customerMissing}
        />
      )}
    </div>
  );
}
