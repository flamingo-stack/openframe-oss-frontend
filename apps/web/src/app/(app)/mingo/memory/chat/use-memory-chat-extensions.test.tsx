import type { ChatHostExtensions, PendingToolCallData } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useMemoryChatExtensions } from './use-memory-chat-extensions';

const { gate } = vi.hoisted(() => ({ gate: { value: 'on' } }));

vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagGate: () => gate.value }));
vi.mock('@/app/(app)/monitoring/profiles/use-profile-customers', () => ({
  useProfileCustomers: () => ({ options: [] }),
}));
vi.mock('./memory-approval-input', () => ({ MemoryApprovalInput: () => null }));

function extensionsWhen(value: string): ChatHostExtensions {
  gate.value = value;
  let result: ChatHostExtensions = {};
  function Probe() {
    result = useMemoryChatExtensions(() => {});
    return null;
  }
  const root = createRoot(document.createElement('div'));
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  act(() => root.render(<Probe />));
  act(() => root.unmount());
  return result;
}

const CALL = {} as PendingToolCallData;

it.each(['on', 'loading'])('says a standing approval is for one customer while the flag is %s', value => {
  const { approvalRuleScopeLabel } = extensionsWhen(value);
  expect(approvalRuleScopeLabel?.('ALWAYS', CALL)).toBe('Always approve for this customer');
  expect(approvalRuleScopeLabel?.('SESSION', CALL)).toBe('Approve for this chat');
});

it('adds nothing to the chat with the flag off', () => {
  expect(extensionsWhen('off')).toEqual({});
});
