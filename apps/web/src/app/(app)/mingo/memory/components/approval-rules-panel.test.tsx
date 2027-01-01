/* oxlint-disable no-unsafe-optional-chaining -- `(value?.field as Type).other` throws when `value` is missing, and in
 * a test that is the failure it should be. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApprovalRulesPanel } from './approval-rules-panel';

const api = vi.hoisted(() => ({ graphql: vi.fn(), toast: vi.fn() }));
/** The permissions the role lacks (RBAC): none unless a test takes one away. */
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));

vi.mock(import('../api/memory-api'), async importOriginal => ({
  ...(await importOriginal()),
  memoryGraphql: api.graphql,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast: api.toast }),
}));

const rule = {
  id: 'approval-rule-1',
  toolName: 'createKnowledgeBaseArticle',
  toolTitle: 'Create Knowledge Base article',
  organization: { id: 'org-1', name: 'Northwind' },
  scope: 'ALWAYS',
  enabled: true,
};

let container: HTMLDivElement;
let root: Root;

async function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <ApprovalRulesPanel />
      </QueryClientProvider>,
    );
  });
  await flushUpdates();
}

async function flushUpdates() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

function disableButton() {
  return container.querySelector<HTMLButtonElement>('button[aria-label^="Disable approval for"]');
}

describe('ApprovalRulesPanel', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    denied.clear();
    api.graphql.mockResolvedValue({ toolApprovalRules: [rule] });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each([
    { toolTitle: 'Create Knowledge Base article', shown: 'Create Knowledge Base article' },
    { toolTitle: '  ', shown: 'Create knowledge base article' },
  ])('names the tool "$shown" for the title "$toolTitle"', async ({ toolTitle, shown }) => {
    api.graphql.mockResolvedValue({ toolApprovalRules: [{ ...rule, toolTitle }] });
    await renderPanel();

    expect(disableButton()?.getAttribute('aria-label')).toBe(`Disable approval for ${shown} at Northwind`);
  });

  it('keeps the active list available on a backend without the filter argument', async () => {
    api.graphql
      .mockRejectedValueOnce(
        new Error("Validation error (UnknownArgument@[toolApprovalRules]) : Unknown field argument 'filter'"),
      )
      .mockResolvedValueOnce({ toolApprovalRules: [rule, { ...rule, id: 'disabled', enabled: false }] });
    await renderPanel();

    expect(api.graphql.mock.calls[0]?.[0]).toContain('toolApprovalRules(filter: { enabled: true })');
    expect(api.graphql.mock.calls[1]?.[0]).toContain('toolApprovalRules {');
    expect(container.querySelectorAll('button[aria-label^="Disable approval for"]')).toHaveLength(1);
  });

  it('removes a rule after the server disables it', async () => {
    api.graphql
      .mockResolvedValueOnce({ toolApprovalRules: [rule] })
      .mockResolvedValueOnce({ disableToolApprovalRule: { rule: { ...rule, enabled: false }, userErrors: [] } })
      .mockResolvedValue({ toolApprovalRules: [] });
    await renderPanel();

    const button = disableButton();
    expect(button?.getAttribute('aria-label')).toContain('Northwind');
    await act(async () => button?.click());
    await flushUpdates();

    expect(container.textContent).toContain('No active approval rules.');
    expect(api.graphql.mock.calls[0]?.[0]).toContain('toolApprovalRules(filter: { enabled: true })');
    expect(api.graphql.mock.calls[2]?.[0]).toContain('toolApprovalRules(filter: { enabled: true })');
    expect(api.graphql.mock.calls[1]?.[1]).toEqual({ input: { ruleId: rule.id } });
  });

  it.each([
    {
      response: { rule: null, userErrors: [{ code: 'UNAVAILABLE', message: 'Please retry' }] },
      message: 'Please retry',
    },
    { response: { rule, userErrors: [] }, message: 'Approval rule was not disabled.' },
  ])('keeps the rule available when the server reports $message', async ({ response, message }) => {
    api.graphql
      .mockResolvedValueOnce({ toolApprovalRules: [rule] })
      .mockResolvedValueOnce({ disableToolApprovalRule: response });
    await renderPanel();

    const button = disableButton();
    expect(button).not.toBeNull();
    await act(async () => button?.click());
    await flushUpdates();

    expect(api.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't disable the approval rule", description: message }),
    );
    expect(disableButton()).not.toBeNull();
  });

  it('draws Disable disabled with the reason without Manage on Mingo, and sends nothing', async () => {
    denied.add('MINGO_MANAGE');
    await renderPanel();

    const button = disableButton();
    expect(button?.disabled).toBe(true);
    await act(async () => button?.click());
    expect(api.graphql).toHaveBeenCalledTimes(1);
    act(() => (button?.parentElement as HTMLElement).focus());
    expect(document.body.textContent).toContain('Needs MINGO_MANAGE');
  });
});
