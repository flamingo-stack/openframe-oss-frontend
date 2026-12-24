import type { ApprovalInputEditorProps } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROVAL_NEEDED_TEXT } from '@/app/components/approvals/use-approval-failure-toast';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import { noteApprovalOutcome, useMingoApprovalRefusalStore } from '../../stores/mingo-approval-refusal-store';
import {
  FORGET_MEMORY_TOOL,
  MEMORY_REMEMBER_PREVIEW_STALE,
  memoryChatQueryKeys,
  REMEMBER_MEMORY_TOOL,
} from '../api/memory-chat-api';
import { MemoryApprovalInput } from './memory-approval-input';

// The editors themselves are covered in memory-approval-editors.test.tsx: here they only report what they would send,
// once on mount (as the real ones do from an effect) and on "Edit".
function FakeEditor({ onChange }: ApprovalInputEditorProps) {
  useEffect(() => onChange({ ready: true }), [onChange]);
  return (
    <button
      type="button"
      onClick={() =>
        onChange({ ready: true, input: { remember: { text: 'Shorter', kind: 'RULE', scope: { kind: 'TENANT' } } } })
      }
    >
      Edit
    </button>
  );
}
const adminRole = vi.hoisted(() => ({ gate: 'allowed' as PermissionGate }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAdminRoleGate: () => adminRole.gate }));
vi.mock('./remember-approval-editor', () => ({ RememberApprovalEditor: FakeEditor }));
vi.mock('./forget-approval-editor', () => ({ ForgetApprovalEditor: FakeEditor }));

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = vi.fn();
  useMingoApprovalRefusalStore.setState({ refusals: {} });
  adminRole.gate = 'allowed';
  queryClient = new QueryClient();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(toolName: string) {
  const call = { toolName, toolExecutionRequestId: 'exec-1' } as ApprovalInputEditorProps['call'];
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <MemoryApprovalInput approvalRequestId="req-1" call={call} disabled={false} onChange={vi.fn()} />
      </QueryClientProvider>,
    ),
  );
}

const alertText = () => container.querySelector('[role="alert"]')?.textContent ?? null;
const refuse = (error: unknown) => act(() => noteApprovalOutcome('req-1', error));

describe('MemoryApprovalInput', () => {
  it("says on the card that a refused Remember was not kept, in the server's words", () => {
    render(REMEMBER_MEMORY_TOOL);
    expect(alertText()).toBeNull();

    refuse(Object.assign(new Error('This rule is too long, shorten it.'), { code: 'BAD_REQUEST' }));
    expect(alertText()).toBe('Not kept. This rule is too long, shorten it.');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  });

  it('says a plain retry when the Approve failed without a refusal (a 502, an internal error)', () => {
    render(REMEMBER_MEMORY_TOOL);
    refuse(new Error('Request failed with status 502'));
    expect(alertText()).toBe('Not kept. Something went wrong. Try again.');

    refuse(Object.assign(new Error('NullPointerException'), { code: 'INTERNAL_ERROR' }));
    expect(alertText()).toBe('Not kept. Something went wrong. Try again.');
  });

  it('names a refused Forget as nothing forgotten', () => {
    render(FORGET_MEMORY_TOOL);
    refuse(Object.assign(new Error('Already forgotten.'), { code: 'MEMORY_INVALID_INPUT' }));
    expect(alertText()).toBe('Nothing was forgotten. Already forgotten.');
  });

  it('refreshes only the refused Remember call once when its preview expired or changed', () => {
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    render(REMEMBER_MEMORY_TOOL);
    const error = Object.assign(new Error('This Remember preview changed or expired.'), {
      code: MEMORY_REMEMBER_PREVIEW_STALE,
    });

    refuse(error);
    refuse(error);

    expect(invalidate).toHaveBeenCalledExactlyOnceWith(
      { queryKey: memoryChatQueryKeys.rememberPreviewForCall('req-1', 'exec-1') },
      { cancelRefetch: false },
    );
    expect(alertText()).toBe('Not kept. This Remember preview changed or expired.');
  });

  it.each([
    { tool: REMEMBER_MEMORY_TOOL, lead: 'Not kept.' },
    { tool: FORGET_MEMORY_TOOL, lead: 'Nothing was forgotten.' },
  ])("says who has to approve what the person's role does not allow ($tool)", ({ tool, lead }) => {
    adminRole.gate = 'denied';
    render(tool);
    refuse(Object.assign(new Error('Access denied'), { code: 'FORBIDDEN' }));
    expect(alertText()).toBe(`${lead} ${APPROVAL_NEEDED_TEXT}`);
  });

  it("keeps the server's words for the Owner and Admins", () => {
    render(REMEMBER_MEMORY_TOOL);
    refuse(Object.assign(new Error('Access denied'), { code: 'FORBIDDEN' }));
    expect(alertText()).toBe('Not kept. Access denied');
  });

  it('lets the refusal go once the approver changes the answer, and with the next Approve', () => {
    render(REMEMBER_MEMORY_TOOL);
    refuse(Object.assign(new Error('This rule is too long, shorten it.'), { code: 'BAD_REQUEST' }));
    act(() => container.querySelector('button')?.click());
    expect(alertText()).toBeNull();

    refuse(Object.assign(new Error('This rule is too long, shorten it.'), { code: 'BAD_REQUEST' }));
    expect(alertText()).not.toBeNull();
    act(() => noteApprovalOutcome('req-1'));
    expect(alertText()).toBeNull();
  });
});
