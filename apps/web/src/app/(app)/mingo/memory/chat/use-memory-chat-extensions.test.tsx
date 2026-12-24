import type { ChatHostExtensions, PendingToolCallData } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useMemoryChatExtensions } from './use-memory-chat-extensions';

const { gate } = vi.hoisted(() => ({ gate: { value: 'on' } }));

vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagGate: () => gate.value }));
vi.mock('@/app/hooks/use-users-by-id', () => ({ useUsersById: () => ({ users: new Map(), isLoading: false }) }));
vi.mock('@/app/(app)/monitoring/profiles/use-profile-customers', () => ({
  useProfileCustomers: () => ({ options: [] }),
}));
vi.mock('./memory-approval-input', () => ({ MemoryApprovalInput: () => null }));
vi.mock('./applied-rule-actions', () => ({ AppliedRuleActions: () => null }));
vi.mock('./applied-session-note-actions', () => ({ AppliedSessionNoteActions: () => null }));

function extensionsWhen(value: string): ChatHostExtensions {
  gate.value = value;
  let result: ChatHostExtensions = {};
  function Probe() {
    result = useMemoryChatExtensions(() => {}, 'dialog-1');
    return null;
  }
  const root = createRoot(document.createElement('div'));
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  act(() => root.render(<Probe />));
  act(() => root.unmount());
  return result;
}

const CALL = {} as PendingToolCallData;

it.each(['on', 'loading'])('uses the approved scope labels while the flag is %s', value => {
  const { approvalRuleScopeLabel } = extensionsWhen(value);
  expect(approvalRuleScopeLabel?.('ALWAYS', CALL)).toBe('Always approve');
  expect(approvalRuleScopeLabel?.('SESSION', CALL)).toBe('Approve for this chat');
});

it('adds nothing to the chat with the flag off', () => {
  expect(extensionsWhen('off')).toEqual({});
});

it('provides rule and session-note actions only once Memory is on', () => {
  expect(extensionsWhen('loading').appliedRules).toBeUndefined();
  expect(extensionsWhen('on').appliedRules).toMatchObject({
    renderRuleActions: expect.any(Function),
    renderSessionNoteActions: expect.any(Function),
  });
});
