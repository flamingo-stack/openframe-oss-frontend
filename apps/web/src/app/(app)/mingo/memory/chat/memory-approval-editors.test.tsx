import {
  ApprovalBatchMessage,
  ChatHostExtensionsProvider,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { LoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import type { RememberApprovalDraft, RememberApprovalPreview } from '../api/memory-chat-api';
import { ForgetApprovalEditor } from './forget-approval-editor';
import { RememberApprovalEditor } from './remember-approval-editor';

type ApiResponse = { ok: boolean; data?: unknown; error?: string };
type EditorState = { ready: boolean; input?: unknown };

const spies = vi.hoisted(() => ({
  post: vi.fn<
    (url: string, body?: { query?: string; variables?: { draft?: RememberApprovalDraft } }) => Promise<ApiResponse>
  >(),
}));

vi.mock('@/lib/api-client', () => ({ apiClient: { post: spies.post } }));
vi.mock('@/app/hooks/use-users-by-id', () => ({ useUsersById: () => ({ users: new Map(), isLoading: false }) }));
vi.mock('@/app/(app)/monitoring/profiles/use-profile-customers', () => ({
  useProfileCustomers: () => ({ options: [{ value: 'org-1', label: 'First customer' }], isLoading: false }),
}));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({ options: [{ value: 'org-2', label: 'Second customer' }], isLoading: false }),
}));

let container: HTMLDivElement;
let root: Root;

// The multi-customer picker measures its chips; jsdom has no ResizeObserver.
class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= NoopResizeObserver;

const customerResponse = { ok: true, data: { data: { nodes: [], organizations: { edges: [] } } } };

function rememberResponse(overrides: Partial<RememberApprovalPreview> = {}): ApiResponse {
  const preview: RememberApprovalPreview = {
    previousText: null,
    ruleCount: 4,
    estimatedTokens: 900,
    maxTokens: 2000,
    checkedRuleCount: 4,
    checkedRuleCounts: null,
    conflictStatus: 'CLEAR',
    conflicts: [],
    previewId: 'checked-draft',
    ...overrides,
  };
  return { ok: true, data: { data: { rememberApprovalPreview: preview } } };
}

beforeEach(() => {
  spies.post.mockImplementation(async (_url, body) =>
    body?.query?.includes('rememberApprovalPreview') ? rememberResponse() : customerResponse,
  );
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

async function settleDraft() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 420));
  });
  await flush();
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
    entry: { id: factId },
    revision: { id: `${factId}-r1`, text: `Fact ${factId}`, kind: 'RULE', recordedAt: null, actor: null },
    suggested,
    status,
    reason: null,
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

    expect(lastState(onChange)).toEqual({ ready: true, input: { forget: { entryIds: ['f1'] } } });
    const boxes = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="checkbox"]'));
    expect(boxes).toHaveLength(3);
    expect(boxes[2]?.disabled).toBe(true);

    await act(async () => boxes[1]?.click());
    expect(lastState(onChange)).toEqual({ ready: true, input: { forget: { entryIds: ['f1', 'f2'] } } });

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

  it.each([
    { ok: true, data: { data: { forgetApprovalPreview: null } } },
    { ok: false, error: 'Preview unavailable' },
  ])('retains the single-fact legacy approval when the preview is unavailable (%j)', async response => {
    spies.post.mockResolvedValue(response);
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
  it('keeps Rule as the default for older proposals and approves only checked wording', async () => {
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor approvalRequestId="req-2" call={rememberCall} disabled={false} onChange={onChange} />,
    );
    await flush();
    expect(lastState(onChange)).toEqual({
      ready: true,
      input: {
        remember: {
          text: 'Patch on Sundays',
          kind: 'RULE',
          scope: { kind: 'CUSTOMER', organizationIds: [toGlobalId('Organization', 'org-1')] },
          previewId: 'checked-draft',
        },
      },
    });

    await act(async () => setTextarea('Patch on Sundays, 02:00-05:00'));
    expect(lastState(onChange)).toEqual({ ready: false });
    await settleDraft();
    expect(lastState(onChange)).toEqual({
      ready: true,
      input: {
        remember: {
          text: 'Patch on Sundays, 02:00-05:00',
          kind: 'RULE',
          scope: { kind: 'CUSTOMER', organizationIds: [toGlobalId('Organization', 'org-1')] },
          previewId: 'checked-draft',
        },
      },
    });

    await act(async () => setTextarea('   '));
    expect(lastState(onChange)).toEqual({ ready: false });
  });

  it('validates the trimmed wording against the editor limit', async () => {
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor approvalRequestId="req-2" call={rememberCall} disabled={false} onChange={onChange} />,
    );

    await act(async () => setTextarea('  Patch on Sundays  '));
    await flush();
    expect(lastState(onChange)).toMatchObject({ ready: true, input: { remember: { text: 'Patch on Sundays' } } });

    const text = 'x'.repeat(4000);
    await act(async () => setTextarea(`  ${text}  `));
    await settleDraft();
    expect(lastState(onChange)).toMatchObject({ ready: true, input: { remember: { text } } });

    await act(async () => setTextarea(`${text}x`));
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
    expect(lastState(onChange)).toEqual({
      ready: true,
      input: { remember: { text, kind: 'NOTE', scope: { kind: 'SESSION' } } },
    });

    await act(async () => rule?.click());
    await settleDraft();
    expect(lastState(onChange)).toEqual({
      ready: true,
      input: { remember: { text, kind: 'RULE', scope: { kind: 'SESSION' }, previewId: 'checked-draft' } },
    });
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
    expect(container.querySelector('input[placeholder="Pick one customer or several"]')).not.toBeNull();
  });

  it('sends Organization GraphQL IDs when the approver adds another customer', async () => {
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor approvalRequestId="req-5" call={rememberCall} disabled={false} onChange={onChange} />,
    );
    expect(container.textContent).toContain('First customer');
    // With a customer picked the field shows its chip, not the placeholder.
    const picker = container.querySelector<HTMLInputElement>('input[type="text"]');
    await act(async () => picker?.focus());
    const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(element =>
      element.textContent?.includes('Second customer'),
    );
    expect(option).toBeDefined();
    await act(async () => option?.click());
    await settleDraft();
    expect(lastState(onChange)).toEqual({
      ready: true,
      input: {
        remember: {
          text: 'Patch on Sundays',
          kind: 'RULE',
          scope: {
            kind: 'CUSTOMER',
            organizationIds: [toGlobalId('Organization', 'org-1'), toGlobalId('Organization', 'org-2')],
          },
          previewId: 'checked-draft',
        },
      },
    });
  });
});

describe('RememberApprovalEditor preview', () => {
  it('keeps the previous wording with the coverage of a clear edit', async () => {
    spies.post.mockResolvedValue(
      rememberResponse({
        previousText: 'Patch on Mondays',
        checkedRuleCount: 1,
        checkedRuleCounts: { personal: 0, customer: 1, workspace: 0, session: 0 },
      }),
    );
    await render(
      <RememberApprovalEditor approvalRequestId="req" call={rememberCall} disabled={false} onChange={vi.fn()} />,
    );
    await flush();
    expect(container.textContent).toContain('Patch on Mondays');
    expect(container.textContent).toContain('No conflicts found across 1 checked rule.');
    expect(container.textContent).toContain('1 customer');
  });

  it('identifies the one replacement and the two customers whose exceptions remain active', async () => {
    const customer = (name: string) => ({
      text: 'Patch on Saturdays',
      scope: { kind: 'CUSTOMER' as const, organizations: [{ id: name, name }] },
      effectiveRule: 'EXISTING' as const,
    });
    spies.post.mockResolvedValue(
      rememberResponse({
        conflictStatus: 'REPLACEMENT',
        conflicts: [
          customer('Orchid'),
          { text: 'Patch on Fridays', scope: { kind: 'TENANT', organizations: [] }, effectiveRule: 'UNDETERMINED' },
          customer('Linden'),
        ],
      }),
    );
    const call = { ...rememberCall, toolCallArguments: { text: 'Patch on Sundays', visibility: 'TENANT' } };
    await render(<RememberApprovalEditor approvalRequestId="req" call={call} disabled={false} onChange={vi.fn()} />);
    await flush();
    expect(spies.post.mock.calls[0]?.[1]?.query).toContain('scope { kind organizations { id name } }');
    expect(container.textContent).toContain('Orchid');
    expect(container.textContent).toContain('Linden');
    expect(container.textContent?.match(/The saved Customer rule will apply/g)).toHaveLength(2);
    expect(container.textContent?.match(/Approving replaces this rule/g)).toHaveLength(1);
    expect(container.querySelector('strong')?.parentElement?.parentElement?.textContent).toContain('Patch on Fridays');
  });

  it('blocks approval and asks to narrow the scope instead of retrying an oversized comparison', async () => {
    spies.post.mockResolvedValue(rememberResponse({ conflictStatus: 'LIMIT_EXCEEDED', previewId: null }));
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor approvalRequestId="req" call={rememberCall} disabled={false} onChange={onChange} />,
    );
    await flush();
    expect(lastState(onChange)).toEqual({ ready: false });
    expect(container.textContent).toContain('Narrow');
    expect(container.textContent).not.toContain('Try Again');
    expect(container.querySelector('textarea')?.disabled).toBe(false);
  });

  it('passes the replacement preview to the original Approve button and keeps Reject available during checking', async () => {
    let resolvePreview!: (result: ApiResponse) => void;
    spies.post.mockImplementation(async (_url, body) => {
      if (!body?.query?.includes('rememberApprovalPreview')) return customerResponse;
      return new Promise(resolve => {
        resolvePreview = resolve;
      });
    });
    const approve = vi.fn();
    const reject = vi.fn();
    await render(
      <ChatHostExtensionsProvider
        value={{
          approvalInput: {
            handles: () => true,
            render: props => <RememberApprovalEditor {...props} />,
          },
        }}
      >
        <ApprovalBatchMessage
          data={{ approvalRequestId: 'req-approve', approvalType: 'ADMIN', toolCalls: [rememberCall] }}
          status="pending"
          onApprove={approve}
          onReject={reject}
        />
      </ChatHostExtensionsProvider>,
    );
    const button = (label: string) =>
      Array.from(container.querySelectorAll('button')).find(element => element.textContent?.trim() === label);
    expect(button('Approve')?.disabled).toBe(true);
    expect(button('Reject')?.disabled).toBe(false);
    await act(async () => {
      resolvePreview(
        rememberResponse({
          conflictStatus: 'REPLACEMENT',
          conflicts: [
            { text: 'Patch on Saturdays', scope: { kind: 'CUSTOMER', organizations: [] }, effectiveRule: 'PROPOSED' },
          ],
          previewId: 'replace-saturdays',
        }),
      );
    });
    await flush();
    expect(button('Approve')?.disabled).toBe(false);
    expect(button('Replace existing rule')).toBeUndefined();
    expect(button('Edit draft')).toBeUndefined();
    await act(async () => button('Approve')?.click());
    expect(approve).toHaveBeenCalledWith('req-approve', {
      toolCallInputs: [
        {
          remember: {
            toolExecutionRequestId: 'call-2',
            text: 'Patch on Sundays',
            kind: 'RULE',
            scope: { kind: 'CUSTOMER', organizationIds: [toGlobalId('Organization', 'org-1')] },
            previewId: 'replace-saturdays',
          },
        },
      ],
    });
  });

  it('shows the existing wording and layer and explains that Approve replaces it', async () => {
    spies.post.mockImplementation(async (_url, body) =>
      body?.query?.includes('rememberApprovalPreview')
        ? rememberResponse({
            previousText: 'Patch on Saturdays',
            estimatedTokens: 2100,
            conflictStatus: 'REPLACEMENT',
            conflicts: [
              { text: 'Patch on Saturdays', scope: { kind: 'CUSTOMER', organizations: [] }, effectiveRule: 'PROPOSED' },
            ],
            previewId: 'replace-saturdays',
          })
        : customerResponse,
    );
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor approvalRequestId="req-6" call={rememberCall} disabled={false} onChange={onChange} />,
    );
    await flush();
    expect(container.textContent).toContain('Patch on Saturdays');
    expect(container.textContent).toContain('Customer · Patch on Saturdays');
    expect(container.textContent).toContain('Approving replaces this rule.');
    // The polite region announces it once: no alert nested in it.
    expect(container.querySelector('[aria-live="polite"] [role="alert"]')).toBeNull();
    expect(container.textContent).toContain('Once kept: 4 rules');
    expect(container.textContent).toContain('over the budget');
    expect(lastState(onChange)).toMatchObject({ ready: true, input: { remember: { previewId: 'replace-saturdays' } } });
  });

  it('states that a proposed Customer rule wins within the overlap and retains the Workspace rule', async () => {
    spies.post.mockResolvedValue(
      rememberResponse({
        conflictStatus: 'CONFLICT',
        conflicts: [
          { text: 'Patch on Saturdays', scope: { kind: 'TENANT', organizations: [] }, effectiveRule: 'PROPOSED' },
        ],
      }),
    );
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor approvalRequestId="req-7" call={rememberCall} disabled={false} onChange={onChange} />,
    );
    await flush();

    expect(container.textContent).toContain('Workspace · Patch on Saturdays');
    expect(container.textContent).toContain('The proposed Customer rule will apply where both rules match.');
    expect(container.textContent).toContain('The conflicting rules stay active wherever they still apply.');
    expect(container.textContent).not.toContain('Approving replaces this rule.');
    expect(lastState(onChange)).toMatchObject({ ready: true, input: { remember: { previewId: 'checked-draft' } } });
  });

  it('refreshes a preview on return to the tab when the check is more than five minutes old', async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    const previewCalls = () =>
      spies.post.mock.calls.filter(([, body]) => body?.query?.includes('rememberApprovalPreview'));
    onTestFinished(async () => {
      clock.mockRestore();
      await act(async () => focusManager.setFocused(undefined));
    });

    await render(
      <RememberApprovalEditor approvalRequestId="req-focus" call={rememberCall} disabled={false} onChange={vi.fn()} />,
    );
    await flush();
    expect(previewCalls()).toHaveLength(1);

    await act(async () => focusManager.setFocused(false));
    clock.mockReturnValue(now + 4 * 60 * 1000);
    await act(async () => focusManager.setFocused(true));
    await flush();
    expect(previewCalls()).toHaveLength(1);

    await act(async () => focusManager.setFocused(false));
    clock.mockReturnValue(now + 6 * 60 * 1000);
    await act(async () => focusManager.setFocused(true));
    await flush();
    expect(previewCalls()).toHaveLength(2);
  });

  it('blocks approval while the draft changes and ignores a late preview for the outgoing wording', async () => {
    let resolveStale!: (result: ApiResponse) => void;
    spies.post.mockImplementation(async (_url, body) => {
      if (!body?.query?.includes('rememberApprovalPreview')) return customerResponse;
      const { text } = body.variables?.draft ?? {};
      if (text === 'Patch on Mondays') {
        return new Promise(resolve => {
          resolveStale = resolve;
        });
      }
      if (text === 'Patch approved test machines') return rememberResponse({ previewId: 'checked-test-machines' });
      return rememberResponse({
        conflictStatus: 'REPLACEMENT',
        conflicts: [
          { text: 'Patch on Saturdays', scope: { kind: 'CUSTOMER', organizations: [] }, effectiveRule: 'PROPOSED' },
        ],
        previewId: 'replace-saturdays',
      });
    });
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor approvalRequestId="req-8" call={rememberCall} disabled={false} onChange={onChange} />,
    );
    await flush();
    expect(lastState(onChange)).toMatchObject({ ready: true, input: { remember: { previewId: 'replace-saturdays' } } });

    await act(async () => setTextarea('Patch on Mondays'));
    expect(lastState(onChange)).toEqual({ ready: false });
    expect(container.textContent).not.toContain('Approving replaces this rule.');
    expect(container.querySelector('[aria-live="polite"] [aria-busy="true"]')).not.toBeNull();
    await settleDraft();
    expect(lastState(onChange)).toEqual({ ready: false });

    await act(async () => setTextarea('Patch approved test machines'));
    expect(lastState(onChange)).toEqual({ ready: false });
    await settleDraft();
    expect(container.textContent).toContain('No conflicts found across 4 checked rules.');
    await act(async () => {
      resolveStale(rememberResponse({ conflictStatus: 'BLOCKED', previewId: null }));
    });

    expect(lastState(onChange)).toEqual({
      ready: true,
      input: {
        remember: {
          text: 'Patch approved test machines',
          kind: 'RULE',
          scope: { kind: 'CUSTOMER', organizationIds: [toGlobalId('Organization', 'org-1')] },
          previewId: 'checked-test-machines',
        },
      },
    });
    expect(container.textContent).toContain('No conflicts found across 4 checked rules.');
    expect(container.textContent).not.toContain('Edit the draft above to resolve these conflicts');
  });

  it.each([
    rememberResponse({ conflictStatus: 'BLOCKED', previewId: null }),
    rememberResponse({
      conflictStatus: 'CONFLICT',
      conflicts: [
        {
          text: 'A rule with unresolved precedence',
          scope: { kind: 'PERSONAL', organizations: [] },
          effectiveRule: 'UNDETERMINED',
        },
      ],
    }),
    rememberResponse({ conflictStatus: 'UNAVAILABLE', previewId: null }),
    { ok: false, error: 'Preview unavailable' },
  ])('does not enable approval when the conflict check did not establish a safe action (%j)', async response => {
    spies.post.mockResolvedValue(response);
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor approvalRequestId="req-8" call={rememberCall} disabled={false} onChange={onChange} />,
    );
    await flush();
    expect(lastState(onChange)).toEqual({ ready: false });
    expect(container.textContent).not.toContain('No conflicts found');
  });

  it('explains an oversized rule without retrying and enables approval after shortening', async () => {
    const oversized = '界'.repeat(2100);
    const reason = 'This rule is too long, shorten it.';
    spies.post.mockImplementation(async (_url, body) => {
      if (!body?.query?.includes('rememberApprovalPreview')) return customerResponse;
      if (body.variables?.draft?.text === oversized) {
        return {
          ok: true,
          data: {
            data: { rememberApprovalPreview: null },
            errors: [{ message: reason, extensions: { code: 'MEMORY_INVALID_INPUT', field: 'draft.text' } }],
          },
        };
      }
      return rememberResponse();
    });
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor
        approvalRequestId="req-length"
        call={rememberCall}
        disabled={false}
        onChange={onChange}
      />,
    );
    await flush();
    expect(lastState(onChange)).toMatchObject({ ready: true });

    await act(async () => setTextarea(oversized));
    await settleDraft();

    expect(container.textContent).toContain(reason);
    expect(container.textContent).not.toContain('Could not check for conflicting rules.');
    expect(container.textContent).not.toContain('Try Again');
    expect(lastState(onChange)).toEqual({ ready: false });

    await act(async () => setTextarea('Use the approved maintenance window.'));
    expect(container.textContent).not.toContain(reason);
    await settleDraft();

    expect(lastState(onChange)).toMatchObject({
      ready: true,
      input: { remember: { text: 'Use the approved maintenance window.', previewId: 'checked-draft' } },
    });
  });

  it.each([
    { ok: true, data: { data: { rememberApprovalPreview: null } } },
    { ok: true, data: { errors: [{ message: 'Access denied', extensions: { code: 'FORBIDDEN' } }] } },
  ])('does not expose approval or offer a retry when the preview cannot be read (%j)', async response => {
    spies.post.mockResolvedValue(response);
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor
        approvalRequestId="req-denied"
        call={rememberCall}
        disabled={false}
        onChange={onChange}
      />,
    );
    await flush();

    expect(container.textContent).toContain('Could not check for conflicting rules.');
    expect(container.textContent).not.toContain('Try Again');
    expect(lastState(onChange)).toEqual({ ready: false });
  });

  it('can retry an unavailable conflict check without changing the draft', async () => {
    spies.post.mockImplementationOnce(async () => rememberResponse({ conflictStatus: 'UNAVAILABLE', previewId: null }));
    const onChange = vi.fn();
    await render(
      <RememberApprovalEditor approvalRequestId="req-retry" call={rememberCall} disabled={false} onChange={onChange} />,
    );
    await flush();
    expect(lastState(onChange)).toEqual({ ready: false });
    const retry = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Try Again');
    expect(retry).toBeDefined();
    await act(async () => retry?.click());
    await flush();

    expect(lastState(onChange)).toMatchObject({ ready: true, input: { remember: { previewId: 'checked-draft' } } });
  });

  it("holds the budget line's place in a loading scope, even with the preview read", async () => {
    const editor = (
      <RememberApprovalEditor approvalRequestId="req-9" call={rememberCall} disabled={false} onChange={vi.fn()} />
    );
    await render(
      <>
        <div data-testid="scoped">
          <LoadingScope>{editor}</LoadingScope>
        </div>
        <div data-testid="loaded">{editor}</div>
      </>,
    );
    await flush();
    const placeOf = (element?: Element | null) =>
      element?.parentElement ? Array.from(element.parentElement.children).indexOf(element) : -1;
    const line = Array.from(container.querySelectorAll('[data-testid="loaded"] p')).find(element =>
      element.textContent?.includes('Once kept: 4 rules'),
    );
    expect(placeOf(line)).toBeGreaterThan(0);
    // Its bar, in the place the line takes among the fields.
    expect(placeOf(container.querySelector('[data-testid="scoped"] .w-3\\/4'))).toBe(placeOf(line));
    expect(container.querySelector('[data-testid="scoped"]')?.textContent).not.toContain('Once kept');
  });
});
