import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApprovalRulesPanel } from './approval-rules-panel';
import { LoadedRulesBanner } from './loaded-rules-banner';

const post = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api-client', () => ({ apiClient: { post } }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ usePermissionRequirement: () => ({ met: true }) }));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => true }));

const approvalError = "Couldn't load approval rules.";
const summaryFallback = 'Rules load when they apply to the chat';
const tokenSummary = '~50 of 2,000 tokens';

let client: QueryClient;
let container: HTMLDivElement;
let root: Root;

function render() {
  act(() => {
    root.render(
      <QueryClientProvider client={client}>
        <LoadedRulesBanner />
        <ApprovalRulesPanel />
      </QueryClientProvider>,
    );
  });
}

function advanceTime(ms: number) {
  return act(async () => vi.advanceTimersByTimeAsync(ms));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  window.history.replaceState(null, '', '/mingo/memory');
  post.mockReset();
  client = new QueryClient();
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('recovers approval rules and the token summary after an outage, then stops sending recovery requests', async () => {
  post.mockResolvedValue({
    ok: true,
    data: { errors: [{ message: "Failed to fetch from Subgraph 'ai-agent'." }] },
  });
  render();
  await advanceTime(65_000);
  expect(container.textContent).toContain(approvalError);
  expect(container.textContent).toContain(summaryFallback);
  // Per query: the first read and two recoveries, each with its one retry.
  expect(post).toHaveBeenCalledTimes(12);

  post.mockClear();
  post.mockImplementation(async (_path, { query }: { query: string }) => ({
    ok: true,
    data: {
      data: query.includes('toolApprovalRules')
        ? { toolApprovalRules: [] }
        : {
            mingoMemoryLoadedSummary: {
              workspaceRuleCount: 1,
              customerRuleCount: 0,
              estimatedTokens: 50,
              maxTokens: 2000,
            },
          },
    },
  }));
  await advanceTime(30_000);
  expect(container.textContent).toContain('No active approval rules.');
  expect(container.textContent).toContain(tokenSummary);
  expect(post).toHaveBeenCalledTimes(2);

  await advanceTime(120_000);
  expect(post).toHaveBeenCalledTimes(2);
});

it('does not retry or poll when both requests were refused', async () => {
  post.mockResolvedValue({
    ok: true,
    data: { errors: [{ message: 'Access denied', extensions: { code: 'FORBIDDEN' } }] },
  });

  render();
  await advanceTime(120_000);

  expect(container.textContent).toContain(approvalError);
  expect(container.textContent).toContain(summaryFallback);
  expect(post).toHaveBeenCalledTimes(2);
});
