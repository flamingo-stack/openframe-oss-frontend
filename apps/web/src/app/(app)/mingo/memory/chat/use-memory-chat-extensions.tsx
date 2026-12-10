'use client';

import type { ChatAppliedRule } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { ChatHostExtensions } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { routes } from '@/lib/routes';
import type { MemoryScopeKind } from '../api/memory-api';
import { FORGET_MEMORY_TOOL, fetchAppliedRules, REMEMBER_MEMORY_TOOL } from '../api/memory-chat-api';
import { scopeSubject } from '../utils/memory-presentation';
import { ForgetApprovalEditor } from './forget-approval-editor';
import { RememberApprovalEditor } from './remember-approval-editor';

const NO_EXTENSIONS: ChatHostExtensions = {};

function isScopeKind(kind: string): kind is MemoryScopeKind {
  return kind === 'SESSION' || kind === 'PERSONAL' || kind === 'CUSTOMER' || kind === 'TENANT';
}

/** "Workspace", "Northwind Logistics +1": the layer a followed rule came from, as the Memory page names it. */
function ruleScopeLabel(rule: ChatAppliedRule): string {
  const { kind, organizationIds, organizationName } = rule.scope;
  if (!isScopeKind(kind)) return kind;
  return scopeSubject({ kind, organizationIds: organizationIds ?? [], organizationName: organizationName ?? null });
}

/**
 * What Mingo Memory adds to the chat while its flag is on: the forget and remember approvals' editors, and the rules
 * an answer followed (loaded for a live answer, opened on the Memory page). Off, the chat is what it was.
 */
export function useMemoryChatExtensions(navigate: (href: string) => void): ChatHostExtensions {
  const enabled = useFeatureFlagGate('ai-mingo-conversation-memory-management') === 'on';
  if (!enabled) return NO_EXTENSIONS;
  return {
    approvalInput: {
      handles: call => call.toolName === FORGET_MEMORY_TOOL || call.toolName === REMEMBER_MEMORY_TOOL,
      render: props =>
        props.call.toolName === FORGET_MEMORY_TOOL ? (
          <ForgetApprovalEditor {...props} />
        ) : (
          <RememberApprovalEditor {...props} />
        ),
    },
    appliedRules: {
      load: fetchAppliedRules,
      scopeLabel: ruleScopeLabel,
      onOpen: () => navigate(routes.mingo.memory({ tab: 'rules' })),
    },
  };
}
