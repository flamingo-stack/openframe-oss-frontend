/**
 * The "Needs you" approvals source lists the requests the Needs approval page lists — every
 * chat and Tech Required ticket waiting on a technician — not only the ones the viewer holds
 * an unread notification for: a super user, or an admin who read the notification, still
 * sees them, so the rows answer to the same requests the Approval requests count counts.
 */
import type { Notification } from '@flamingo-stack/openframe-frontend-core/components/features';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dialog } from '@/app/(app)/tickets/types/dialog.types';
import type { ApprovalDialogNode } from '@/app/components/approvals/approval-dialogs-query';
import type { ApprovalSources } from '@/app/components/approvals/approval-inbox';
import type { SourceStatus } from '@/app/components/approvals/use-approval-sources';
import { routes } from '@/lib/routes';
import { NeedsYouApprovalsSource } from './needs-you-approvals-source';
import type { SourceReport } from './needs-you-rows';

const env = vi.hoisted(() => ({
  sources: null as unknown as ApprovalSources,
  status: null as unknown as SourceStatus,
}));

vi.mock('@/app/components/approvals/use-approval-sources', () => ({
  useApprovalSources: () => ({
    sources: env.sources,
    status: env.status,
    totals: { requests: null, tickets: null },
    techRequiredStatusId: 'lane-tech',
  }),
}));

const TOOL_CALL = { toolExecutionRequestId: 'te-1', toolName: 'run_script', toolTitle: 'Restart spooler' };

function chat(dialogId: string, approvalRequestId: string, approvalType = 'ADMIN'): ApprovalDialogNode {
  return {
    id: `g-${dialogId}`,
    dialogId,
    title: `Chat ${dialogId}`,
    createdAt: '2026-12-02T09:00:00Z',
    pendingApproval: {
      id: approvalRequestId,
      approvalType,
      explanation: null,
      createdAt: '2026-12-02T09:30:00Z',
      toolCalls: [TOOL_CALL],
    },
  } as ApprovalDialogNode;
}

function ticket(id: string, approvalRequestId: string): Dialog {
  return {
    id,
    title: 'Printer offline',
    ticketNumber: 1152,
    dialogId: `fae-${id}`,
    createdAt: '2026-12-02T08:00:00Z',
    organizationName: 'Acme',
    deviceHostname: 'LAPTOP-7',
    pendingApproval: {
      id: approvalRequestId,
      approvalType: 'ADMIN',
      createdAt: '2026-12-02T08:30:00Z',
      toolCalls: [TOOL_CALL],
    },
  } as Dialog;
}

function notification(id: string, approvalRequestId: string, dialogId: string): Notification {
  return {
    id,
    title: 'Approval required',
    description: 'Restarts the print spooler',
    createdAt: Date.parse('2026-12-02T09:30:00Z'),
    read: false,
    category: 'MINGO',
    meta: {
      notificationType: 'MINGO_APPROVAL_REQUEST',
      approvalRequestId,
      approvalType: 'ADMIN',
      dialogId,
      resolution: 'PENDING',
      toolCalls: [TOOL_CALL],
    },
  };
}

function sources(overrides: Partial<ApprovalSources> = {}): ApprovalSources {
  return { notifications: [], dialogs: [], tickets: [], decisions: {}, chatTitles: {}, ...overrides };
}

function status(overrides: Partial<SourceStatus> = {}): SourceStatus {
  return {
    isLoading: false,
    error: null,
    canClaimEmpty: true,
    loaded: 0,
    hasMore: false,
    isLoadingMore: false,
    loadMore: () => {},
    ...overrides,
  };
}

let reports: SourceReport[];
let container: HTMLDivElement;
let root: Root;

async function render() {
  await act(async () => root.render(<NeedsYouApprovalsSource onReport={(_source, next) => void reports.push(next)} />));
  return reports.at(-1);
}

const rowsOf = (report: SourceReport | undefined) => (report?.status === 'ready' ? report.rows : null);

beforeEach(() => {
  reports = [];
  env.sources = sources();
  env.status = status();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('NeedsYouApprovalsSource', () => {
  it('lists the chats and tickets waiting on a technician when the viewer has no notification for them', async () => {
    env.sources = sources({ dialogs: [chat('d-1', 'ar-1')], tickets: [ticket('t-1', 'ar-2')] });

    const rows = rowsOf(await render());

    expect(rows?.map(row => row.key)).toEqual(['approval:ar-1', 'approval:ar-2']);
    expect(rows?.map(row => row.href)).toEqual([routes.approvals, routes.tickets.dialog('t-1', { tab: 'chat' })]);
  });

  it('lists a request once when the viewer has its notification too', async () => {
    env.sources = sources({
      notifications: [notification('n-1', 'ar-1', 'd-1')],
      dialogs: [chat('d-1', 'ar-1')],
    });

    const rows = rowsOf(await render());

    expect(rows?.map(row => row.key)).toEqual(['approval:ar-1']);
    expect(rows?.[0]?.name).toBe('Chat d-1');
  });

  it("leaves out a client's approval and a request decided in this tab, as the Needs approval page does", async () => {
    env.sources = sources({
      dialogs: [chat('d-1', 'ar-client', 'CLIENT'), chat('d-2', 'ar-decided')],
      decisions: { 'ar-decided': 'approved' },
    });

    expect(rowsOf(await render())).toEqual([]);
  });

  it('is loading until the sources answer', async () => {
    env.status = status({ isLoading: true });

    expect(await render()).toEqual({ status: 'loading' });
  });

  it('reports a failure only when nothing loaded, with a retry that reaches the source', async () => {
    const onRetry = vi.fn();
    env.status = status({ error: { message: "Couldn't load the approval requests.", onRetry } });

    const report = await render();
    expect(report).toMatchObject({ status: 'error', isOffline: false });
    if (report?.status === 'error') report.retry();
    expect(onRetry).toHaveBeenCalledOnce();

    env.sources = sources({ dialogs: [chat('d-1', 'ar-1')] });
    expect(rowsOf(await render())?.map(row => row.key)).toEqual(['approval:ar-1']);
  });

  it('reports offline when the failure has no retry', async () => {
    env.status = status({ error: { message: 'offline' } });

    expect(await render()).toMatchObject({ status: 'error', isOffline: true });
  });
});
