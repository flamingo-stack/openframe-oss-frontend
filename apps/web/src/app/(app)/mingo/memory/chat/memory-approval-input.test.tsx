import type { ApprovalInputEditorProps } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { noteApprovalOutcome, useMingoApprovalRefusalStore } from '../../stores/mingo-approval-refusal-store';
import { FORGET_MEMORY_TOOL, REMEMBER_MEMORY_TOOL } from '../api/memory-chat-api';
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
vi.mock('./remember-approval-editor', () => ({ RememberApprovalEditor: FakeEditor }));
vi.mock('./forget-approval-editor', () => ({ ForgetApprovalEditor: FakeEditor }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = vi.fn();
  useMingoApprovalRefusalStore.setState({ refusals: {} });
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
    root.render(<MemoryApprovalInput approvalRequestId="req-1" call={call} disabled={false} onChange={vi.fn()} />),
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
