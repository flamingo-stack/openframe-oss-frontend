/**
 * What OpenFrame's chat can do, as the dock hands it to `EmbeddableChat`: the row status
 * glyphs, and quick actions whose instructions go into the
 * composer. "What to ask Mingo?" is the hub's `/what-can-you-do` command (listed in the runtime's `commandsUrl`
 * catalog), not a prop. The session's engine and its dialog actions reach the panel through
 * `ChatEngineProvider`, not as props.
 */

import type { MingoQuickAction } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUDIT_LOG_QUICK_ACTIONS } from '@/app/(app)/logs-page/audit/lib/audit-mingo';
import { makeFakeChat } from '@/app/(app)/mingo/providers/__tests__/fake-mingo-chat';
import type { ProfileQuickActionPage } from '@/app/(app)/monitoring/profiles/profile-quick-actions';
import type { AiQuickAction } from '@/app/(app)/settings/ai-settings/types/ai-settings';
import { type OpenframeChatProps, useOpenframeChatProps } from './use-openframe-chat-props';

vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', () => ({
  getAgentAccent: () => 'mingo',
  renderQuickActionIcon: () => null,
}));
vi.mock('@/app/(app)/help-center/endpoints', () => ({ KNOWLEDGE_BASE_ROUTE: '/help-center/knowledge-base' }));
vi.mock('@/app/(app)/mingo/hooks/use-mingo-unified-chat-state', () => ({ MINGO_DIALOGS_PAGE_SIZE: 20 }));
vi.mock('@/app/(app)/mingo/context/context-sources', () => ({ useMingoContextEntityTypes: () => [] }));
vi.mock('@/app/(app)/mingo/context/mention-chips/render-mention', () => ({
  renderMingoContextItem: () => null,
  renderMingoRecordChip: () => null,
}));
vi.mock('@/app/(app)/mingo/context/render-context-items', () => ({ renderMingoContextItems: () => null }));
vi.mock('@/app/(app)/mingo/context/use-context-memory', () => ({ useMingoContextMemory: () => undefined }));
const own = vi.hoisted(() => ({ actions: undefined as AiQuickAction[] | undefined, loading: false }));
vi.mock('@/app/(app)/mingo/hooks/use-own-mingo-quick-actions', () => ({ useOwnMingoQuickActions: () => own }));
vi.mock('@/app/(auth)/auth/stores/auth-store', () => ({
  useAuthStore: (select: (state: { user: { firstName: string; lastName: string } }) => unknown) =>
    select({ user: { firstName: 'Ann', lastName: 'Lee' } }),
}));
vi.mock('@/lib/image-url', () => ({ getFullImageUrl: () => undefined }));

const OWN_ACTIONS: AiQuickAction[] = [
  { id: 'qa-1', name: 'Disk cleanup', instructions: 'Free up disk space' },
  { id: 'qa-2', name: 'Check this file', instructions: 'Generic file check' },
];

const chat = makeFakeChat({ activeDialogId: 'd-1' });

let container: HTMLDivElement;
let root: Root;
const seen: { props: OpenframeChatProps | null } = { props: null };

function Probe({
  page,
  audit,
  auditLoading,
}: {
  page?: ProfileQuickActionPage;
  audit?: readonly MingoQuickAction[];
  auditLoading?: boolean;
}) {
  const props = useOpenframeChatProps({
    dialogStatusOf: chat.dialogStatusOf,
    profileQuickActionPage: page,
    auditQuickActions: audit,
    auditQuickActionsLoading: auditLoading,
  });
  useLayoutEffect(() => {
    seen.props = props;
  });
  return null;
}

beforeEach(() => {
  own.actions = undefined;
  own.loading = false;
  seen.props = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Probe />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('useOpenframeChatProps', () => {
  it('hands the chat the row status and its assistant, and no engine or What to ask of its own', () => {
    expect(seen.props).toMatchObject({
      dialogStatusOf: chat.dialogStatusOf,
      activeAgentSlug: 'mingo',
      userDisplayName: 'Ann Lee',
    });
    expect(seen.props).not.toHaveProperty('whatToAsk');
  });

  it("leaves the quick actions to the chat, which reads Mingo's and the page's playbooks", () => {
    expect(seen.props?.mingoWelcome).toEqual({ quickActions: undefined, quickActionsLoading: false });
    expect(seen.props?.pageQuickActions).toBeUndefined();
  });

  it('holds the row while the setting is still read', () => {
    own.loading = true;
    act(() => root.render(<Probe page="list" />));
    expect(seen.props?.mingoWelcome?.quickActionsLoading).toBe(true);
  });

  it('hands over the quick actions the organization wrote itself', () => {
    own.actions = OWN_ACTIONS;
    act(() => root.render(<Probe page="list" />));
    expect(seen.props?.mingoWelcome?.quickActions?.map(action => [action.label, action.prompt])).toEqual([
      ['Disk cleanup', 'Free up disk space'],
      ['Check this file', 'Generic file check'],
    ]);
  });

  it.each([
    ['list', ['Create a profile']],
    ['new', ['Write it with Mingo', 'Check this file']],
    ['edit', ['Check this file']],
  ] satisfies Array<[ProfileQuickActionPage, string[]]>)("offers the %s screen's own buttons", (page, labels) => {
    act(() => root.render(<Probe page={page} />));
    expect(seen.props?.pageQuickActions?.map(action => action.label)).toEqual(labels);
  });

  it('tells a page button apart from an organization action of the same name', () => {
    own.actions = OWN_ACTIONS;
    act(() => root.render(<Probe page="new" />));
    expect(seen.props?.pageQuickActions?.map(action => action.label)).toEqual([
      'Write it with Mingo',
      'Check this file (Windows MDM)',
    ]);
  });

  it("offers an audit page's prompts, and keeps the row loading while the audit log's flags are read", () => {
    act(() => root.render(<Probe audit={AUDIT_LOG_QUICK_ACTIONS} />));
    expect(seen.props?.pageQuickActions).toBe(AUDIT_LOG_QUICK_ACTIONS);
    expect(seen.props?.mingoWelcome?.quickActionsLoading).toBe(false);

    act(() => root.render(<Probe auditLoading />));
    expect(seen.props?.pageQuickActions).toBeUndefined();
    expect(seen.props?.mingoWelcome?.quickActionsLoading).toBe(true);
  });
});
