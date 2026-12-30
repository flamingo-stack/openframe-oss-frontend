import type { ApprovalInputEditorProps } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROVAL_NEEDED_TEXT, approvalApproversQueryKeys } from '@/app/components/approvals/approval-approvers';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import { apiClient } from '@/lib/api-client';
import { getQueryClient } from '@/lib/query-client';
import { noteApprovalOutcome, useMingoApprovalRefusalStore } from '../../stores/mingo-approval-refusal-store';
import {
  FORGET_MEMORY_TOOL,
  MEMORY_REMEMBER_PREVIEW_STALE,
  memoryChatQueryKeys,
  REMEMBER_MEMORY_TOOL,
} from '../api/memory-chat-api';
import { MemoryApprovalInput } from './memory-approval-input';

const draft = { text: 'Patch on Mondays', kind: 'RULE', scope: { kind: 'TENANT' } } as const;
let reportInput: ApprovalInputEditorProps['onChange'];

function FakeEditor({ onChange }: ApprovalInputEditorProps) {
  useEffect(() => {
    reportInput = onChange;
    onChange({ ready: true, input: { remember: { ...draft, previewId: 'original' } } });
  }, [onChange]);
  return null;
}
const adminRole = vi.hoisted(() => ({ gate: 'allowed' as PermissionGate }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAdminRoleGate: () => adminRole.gate }));
vi.mock('./remember-approval-editor', () => ({ RememberApprovalEditor: FakeEditor }));
vi.mock('./forget-approval-editor', () => ({ ForgetApprovalEditor: FakeEditor }));

const answerApprovers = (approvalRequestApprovers: unknown) =>
  vi
    .spyOn(apiClient, 'post')
    .mockResolvedValue({ ok: true, status: 200, data: { data: { approvalRequestApprovers } } });

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = vi.fn();
  useMingoApprovalRefusalStore.setState({ refusals: {} });
  answerApprovers(null);
  adminRole.gate = 'allowed';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root.unmount());
  container.remove();
  getQueryClient().clear();
});

function render(toolName: string) {
  const call = { toolName, toolExecutionRequestId: 'exec-1' } as ApprovalInputEditorProps['call'];
  act(() =>
    root.render(
      <QueryClientProvider client={getQueryClient()}>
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
    const invalidate = vi.spyOn(getQueryClient(), 'invalidateQueries');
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
    act(() => reportInput({ ready: false }));
    expect(alertText()).toBe('Not kept. This Remember preview changed or expired.');
    act(() => reportInput({ ready: true, input: { remember: { ...draft, previewId: 'fresh' } } }));
    expect(alertText()).toBeNull();
    act(() => reportInput({ ready: true, input: { remember: { ...draft, text: 'Shorter' } } }));
    expect(alertText()).toBeNull();
    expect(invalidate).toHaveBeenCalledTimes(1);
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

  it('names who can approve once they are read, as the toast does', async () => {
    adminRole.gate = 'denied';
    const post = answerApprovers([{ firstName: 'Ann', lastName: 'Lee' }]);
    render(REMEMBER_MEMORY_TOOL);
    expect(post).not.toHaveBeenCalled();
    refuse(Object.assign(new Error('Access denied'), { code: 'FORBIDDEN' }));
    await act(async () => {
      await vi.waitFor(() => expect(alertText()).toBe('Not kept. Approval needed from Ann Lee'));
    });
    expect(post).toHaveBeenCalledOnce();
  });

  it.each([
    ['nobody', []],
    ['null, for a chat the person cannot read', null],
  ])('keeps the card and its words when the list is %s', async (_case, approvers) => {
    adminRole.gate = 'denied';
    const post = answerApprovers(approvers);
    render(REMEMBER_MEMORY_TOOL);
    refuse(Object.assign(new Error('Access denied'), { code: 'FORBIDDEN' }));
    await act(async () => {
      await vi.waitFor(() =>
        expect(getQueryClient().getQueryState(approvalApproversQueryKeys.byRequest('req-1'))?.status).toBe('success'),
      );
    });
    expect(post).toHaveBeenCalledOnce();
    expect(alertText()).toBe(`Not kept. ${APPROVAL_NEEDED_TEXT}`);
  });

  it('stays without names when they come after the three seconds the toast waits', async () => {
    vi.useFakeTimers();
    adminRole.gate = 'denied';
    const answer = { ok: true, status: 200, data: { data: { approvalRequestApprovers: [{ firstName: 'Ann' }] } } };
    vi.spyOn(apiClient, 'post').mockReturnValue(new Promise(resolve => setTimeout(resolve, 3_500, answer)));
    render(REMEMBER_MEMORY_TOOL);
    refuse(Object.assign(new Error('Access denied'), { code: 'FORBIDDEN' }));
    await act(() => vi.advanceTimersByTimeAsync(4_000));
    expect(alertText()).toBe(`Not kept. ${APPROVAL_NEEDED_TEXT}`);
  });

  it("keeps the server's words for the Owner and Admins, and asks for no names", () => {
    render(REMEMBER_MEMORY_TOOL);
    refuse(Object.assign(new Error('Access denied'), { code: 'FORBIDDEN' }));
    expect(alertText()).toBe('Not kept. Access denied');
    expect(apiClient.post).not.toHaveBeenCalled();
  });

  it('lets the refusal go once the approver changes the answer, and with the next Approve', () => {
    render(REMEMBER_MEMORY_TOOL);
    refuse(Object.assign(new Error('This rule is too long, shorten it.'), { code: 'BAD_REQUEST' }));
    act(() => reportInput({ ready: true, input: { remember: { ...draft, text: 'Shorter' } } }));
    expect(alertText()).toBeNull();

    refuse(Object.assign(new Error('This rule is too long, shorten it.'), { code: 'BAD_REQUEST' }));
    expect(alertText()).not.toBeNull();
    act(() => noteApprovalOutcome('req-1'));
    expect(alertText()).toBeNull();
  });
});
