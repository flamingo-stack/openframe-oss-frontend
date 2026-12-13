/**
 * Mingo Memory's approval editors: what each hands the approval card. Forget: Mingo's proposals ticked, a changed or gone
 * fact locked, `{ factIds }` out, Approve held while the preview loads or nothing is ticked, released when it fails or names nothing. Remember: nothing changed
 * sends nothing, an edit sends `{ text, kind, scope }`, an empty wording or an unnamed customer holds Approve.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { ForgetApprovalEditor } from './forget-approval-editor';
import { RememberApprovalEditor } from './remember-approval-editor';

type ApiResponse = { ok: boolean; data?: unknown; error?: string };
type EditorState = { ready: boolean; input?: unknown };

const spies = vi.hoisted(() => ({
  post: vi.fn<(url: string, body?: { query?: string }) => Promise<ApiResponse>>(),
}));

vi.mock('@/lib/api-client', () => ({ apiClient: { post: spies.post } }));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({ options: [{ value: 'org-2', label: 'Second customer' }], isLoading: false }),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  spies.post.mockResolvedValue({ ok: true, data: { data: { nodes: [], organizations: { edges: [] } } } });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  spies.post.mockReset();
});

async function render(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
  });
}

async function flush() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

function lastState(onChange: ReturnType<typeof vi.fn>): EditorState {
  return onChange.mock.calls[onChange.mock.calls.length - 1]?.[0] as EditorState;
}

const forgetCall = {
  toolExecutionRequestId: 'call-1',
  toolName: 'forgetConversationMemory',
  requiresApproval: true,
  toolCallArguments: {},
};

function candidate(factId: string, suggested: boolean, status: 'READY' | 'STALE' | 'UNAVAILABLE' = 'READY') {
  return {
    factId,
    revisionId: `${factId}-r1`,
    suggested,
    status,
    text: `Fact ${factId}`,
    kind: 'RULE',
    recordedAt: null,
    author: null,
  };
}

describe('ForgetApprovalEditor', () => {
  it('ticks the proposals, locks a changed fact, and sends the ticked ids', async () => {
    spies.post.mockResolvedValue({
      ok: true,
      data: {
        data: {
          forgetApprovalPreview: {
            toolCalls: [
              {
                toolExecutionRequestId: 'call-1',
                candidates: [candidate('f1', true), candidate('f2', false), candidate('f3', true, 'STALE')],
              },
            ],
          },
        },
      },
    });
    const onChange = vi.fn();
    await render(
      <ForgetApprovalEditor approvalRequestId="req-1" call={forgetCall} disabled={false} onChange={onChange} />,
    );
    expect(onChange).toHaveBeenCalledWith({ ready: false });
    await flush();

    expect(lastState(onChange)).toEqual({ ready: true, input: { factIds: ['f1'] } });
    const boxes = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="checkbox"]'));
    expect(boxes).toHaveLength(3);
    expect(boxes[2]?.disabled).toBe(true);

    await act(async () => boxes[1]?.click());
    expect(lastState(onChange)).toEqual({ ready: true, input: { factIds: ['f1', 'f2'] } });

    await act(async () => boxes[0]?.click());
    await act(async () => boxes[1]?.click());
    expect(lastState(onChange)).toEqual({ ready: false });
  });

  it('blocks approval and offers a retry when a multi-fact preview fails', async () => {
    spies.post.mockResolvedValue({ ok: false, error: 'boom' });
    const onChange = vi.fn();
    const call = { ...forgetCall, toolCallArguments: { entries: [candidate('f1', true), candidate('f2', true)] } };
    await render(<ForgetApprovalEditor approvalRequestId="req-1" call={call} disabled={false} onChange={onChange} />);
    await flush();
    expect(lastState(onChange)).toEqual({ ready: false });
    expect(container.textContent).toContain('Could not load the facts to forget.');
    expect(container.textContent).toContain('Retry');
  });

  it('retains the single-fact legacy approval when the preview is unavailable', async () => {
    spies.post.mockResolvedValue({ ok: true, data: { data: { forgetApprovalPreview: null } } });
    const onChange = vi.fn();
    const call = { ...forgetCall, toolCallArguments: { factId: 'f1', revisionId: 'f1-r1' } };
    await render(<ForgetApprovalEditor approvalRequestId="req-1" call={call} disabled={false} onChange={onChange} />);
    await flush();
    expect(lastState(onChange)).toEqual({ ready: true });
  });
});

const rememberCall = {
  toolExecutionRequestId: 'call-2',
  toolName: 'rememberConversationMemoryRule',
  requiresApproval: true,
  toolCallArguments: { text: 'Patch on Sundays', visibility: 'CUSTOMER', customerId: 'org-1' },
};

function setTextarea(value: string) {
  const textarea = container.querySelector('textarea');
  if (!textarea) throw new Error('no textarea');
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  setter?.call(textarea, value);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('RememberApprovalEditor', () => {
  it('keeps Rule as the default for older proposals and sends an edit only when changed', async () => {
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor approvalRequestId="req-2" call={rememberCall} disabled={false} onChange={onChange} />,
    );
    expect(lastState(onChange)).toEqual({ ready: true });

    await act(async () => setTextarea('Patch on Sundays, 02:00-05:00'));
    expect(lastState(onChange)).toEqual({
      ready: true,
      input: {
        text: 'Patch on Sundays, 02:00-05:00',
        kind: 'RULE',
        scope: { kind: 'CUSTOMER', customerId: 'org-1' },
      },
    });

    await act(async () => setTextarea('   '));
    expect(lastState(onChange)).toEqual({ ready: false });
  });

  it('starts on the proposed Note and keeps it through a text edit until Rule is explicitly selected', async () => {
    const onChange = vi.fn();
    const call = {
      ...rememberCall,
      toolCallArguments: { text: 'The spare laptop is in the cabinet.', visibility: 'SESSION', proposedKind: 'NOTE' },
    };
    await render(<RememberApprovalEditor approvalRequestId="req-2" call={call} disabled={false} onChange={onChange} />);
    const note = container.querySelector<HTMLButtonElement>('[role="radio"][value="NOTE"]');
    const rule = container.querySelector<HTMLButtonElement>('[role="radio"][value="RULE"]');
    expect(note?.getAttribute('aria-checked')).toBe('true');
    expect(rule).not.toBeNull();
    expect(lastState(onChange)).toEqual({ ready: true });

    const text = 'The spare laptop is in the top cabinet.';
    await act(async () => setTextarea(text));
    expect(lastState(onChange)).toEqual({ ready: true, input: { text, kind: 'NOTE', scope: { kind: 'SESSION' } } });

    await act(async () => rule?.click());
    expect(lastState(onChange)).toEqual({ ready: true, input: { text, kind: 'RULE', scope: { kind: 'SESSION' } } });
  });

  it('offers a customer even when Mingo proposed Personal', async () => {
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor
        approvalRequestId="req-3"
        call={{ ...rememberCall, toolCallArguments: { text: 'x', visibility: 'PERSONAL' } }}
        disabled={false}
        onChange={onChange}
      />,
    );
    expect(container.textContent).toContain('Customers');
    expect(container.textContent).toContain('Workspace');
  });

  it('holds Approve on a customer layer Mingo proposed without naming the customer', async () => {
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor
        approvalRequestId="req-4"
        call={{ ...rememberCall, toolCallArguments: { text: 'x', visibility: 'CUSTOMER' } }}
        disabled={false}
        onChange={onChange}
      />,
    );
    expect(lastState(onChange)).toEqual({ ready: false });
    expect(container.textContent).toContain('Customer');
    expect(container.querySelector('input[placeholder="Pick a customer"]')).not.toBeNull();
  });

  it('sends an Organization GraphQL ID when the approver picks another customer', async () => {
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor approvalRequestId="req-5" call={rememberCall} disabled={false} onChange={onChange} />,
    );
    const picker = container.querySelector<HTMLInputElement>('input[placeholder="Pick a customer"]');
    await act(async () => picker?.focus());
    const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(element =>
      element.textContent?.includes('Second customer'),
    );
    expect(option).toBeDefined();
    await act(async () => option?.click());
    expect(lastState(onChange)).toEqual({
      ready: true,
      input: {
        text: 'Patch on Sundays',
        kind: 'RULE',
        scope: { kind: 'CUSTOMER', customerId: toGlobalId('Organization', 'org-2') },
      },
    });
  });
});
