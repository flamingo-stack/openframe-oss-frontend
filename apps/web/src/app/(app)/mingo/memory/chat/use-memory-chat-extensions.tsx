'use client';

import type { ChatAppliedRule } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { ChatHostExtensions } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { routes } from '@/lib/routes';
import { FORGET_MEMORY_TOOL, fetchAppliedRules, REMEMBER_MEMORY_TOOL } from '../api/memory-chat-api';
import { useMemoryCustomerNames } from '../hooks/use-memory-customer-names';
import { isMemoryScopeKind, scopeSubject } from '../utils/memory-presentation';
import { ForgetApprovalEditor } from './forget-approval-editor';
import { RememberApprovalEditor } from './remember-approval-editor';

const NO_EXTENSIONS: ChatHostExtensions = {};

/** The forget and remember approvals' editors. */
const APPROVAL_INPUT: ChatHostExtensions['approvalInput'] = {
  handles: call => call.toolName === FORGET_MEMORY_TOOL || call.toolName === REMEMBER_MEMORY_TOOL,
  render: props =>
    props.call.toolName === FORGET_MEMORY_TOOL ? (
      <ForgetApprovalEditor {...props} />
    ) : (
      <RememberApprovalEditor {...props} />
    ),
};

/**
 * "Workspace", "Northwind Logistics +1": the layer a followed rule came from, as the Memory page and the chat's memory
 * strip name it. The API leaves a customer's name out, so it is looked up as theirs are.
 */
function AppliedRuleScope({ rule }: { rule: ChatAppliedRule }) {
  const { kind, organizationIds, organizationName } = rule.scope;
  const ids = organizationIds ?? [];
  const names = useMemoryCustomerNames(kind === 'CUSTOMER' ? ids : []);
  if (!isMemoryScopeKind(kind)) return kind;
  return scopeSubject({ kind, organizationIds: ids, organizationName: organizationName ?? null }, names);
}

function ruleScopeLabel(rule: ChatAppliedRule) {
  return <AppliedRuleScope rule={rule} />;
}

/**
 * What Mingo Memory adds to the chat while its flag is on: the forget and remember approvals' editors, and the rules an
 * answer followed (loaded for a live answer, opened on the Memory page). Off, the chat is what it was.
 *
 * While the flag is unanswered the editors are already drawn: an approval Approved in that window would otherwise go out
 * without the choice they exist for. With the backend's flag off they change nothing (an empty preview and an untouched
 * rule send no input), and the "off" answer takes them away.
 */
export function useMemoryChatExtensions(navigate: (href: string) => void): ChatHostExtensions {
  const gate = useFeatureFlagGate('ai-mingo-conversation-memory-management');
  if (gate === 'off') return NO_EXTENSIONS;
  if (gate === 'loading') return { approvalInput: APPROVAL_INPUT };
  return {
    approvalInput: APPROVAL_INPUT,
    appliedRules: {
      load: fetchAppliedRules,
      scopeLabel: ruleScopeLabel,
      onOpen: () => navigate(routes.mingo.memory({ tab: 'rules' })),
    },
  };
}
