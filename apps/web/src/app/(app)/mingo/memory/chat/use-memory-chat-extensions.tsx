'use client';

import type { ChatAppliedRule } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { ChatHostExtensions } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { routes } from '@/lib/routes';
import { FORGET_MEMORY_TOOL, REMEMBER_MEMORY_TOOL } from '../api/memory-chat-api';
import { isMemoryScopeKind, scopeSubject } from '../utils/memory-presentation';
import { AppliedRuleActions } from './applied-rule-actions';
import { AppliedSessionNoteActions } from './applied-session-note-actions';
import { MemoryApprovalInput } from './memory-approval-input';
import { MEMORY_TOOL_CALL } from './memory-tool-calls';

const NO_EXTENSIONS: ChatHostExtensions = {};

/** The forget and remember approvals' editors, and why the server refused the last Approve. */
const APPROVAL_INPUT: ChatHostExtensions['approvalInput'] = {
  handles: call => call.toolName === FORGET_MEMORY_TOOL || call.toolName === REMEMBER_MEMORY_TOOL,
  render: props => <MemoryApprovalInput {...props} />,
};

const APPROVAL_RULE_SCOPE_LABEL: NonNullable<ChatHostExtensions['approvalRuleScopeLabel']> = scope =>
  scope === 'SESSION' ? 'Approve for this chat' : 'Always approve';

/** "Workspace", "Northwind Logistics +1": the layer a followed rule came from, as the Memory page names it. */
function ruleScopeLabel(rule: ChatAppliedRule): string {
  const { kind, organizations } = rule.scope;
  if (!isMemoryScopeKind(kind)) return kind;
  return scopeSubject({ kind, organizations });
}

/**
 * What Mingo Memory adds to the chat while its flag is on: the forget and remember approvals' editors, its tool calls in
 * words (what a remember keeps, what a search found), and the rules an answer followed (loaded for a live answer, opened
 * on the Memory page). Off, the chat is what it was.
 *
 * While the flag is unanswered the editors are already drawn: an approval Approved in that window would otherwise go out
 * without the choice they exist for. The editors hold multi-entry Forget until its preview is ready. Resolving the flag
 * to off removes the editors.
 */
export function useMemoryChatExtensions(navigate: (href: string) => void, dialogId: string | null): ChatHostExtensions {
  const gate = useFeatureFlagGate('ai-mingo-conversation-memory-management');
  if (gate === 'off') return NO_EXTENSIONS;
  const extensions: ChatHostExtensions = {
    approvalInput: APPROVAL_INPUT,
    approvalRuleScopeLabel: APPROVAL_RULE_SCOPE_LABEL,
    toolCall: MEMORY_TOOL_CALL,
  };
  if (gate === 'loading') return extensions;
  return {
    ...extensions,
    appliedRules: {
      scopeLabel: ruleScopeLabel,
      onOpen: rule => navigate(routes.mingo.memory({ tab: 'rules', entry: rule.id })),
      renderRuleActions: rule => (
        <AppliedRuleActions key={rule.id} entryId={rule.id} dialogId={dialogId} navigate={navigate} />
      ),
      renderSessionNoteActions: note =>
        dialogId && <AppliedSessionNoteActions key={`${dialogId}:${note.id}`} dialogId={dialogId} entryId={note.id} />,
    },
  };
}
