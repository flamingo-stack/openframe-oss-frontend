/* oxlint-disable no-unsafe-optional-chaining -- `(value?.field as Type).other` throws when `value` is missing, and in
 * a test that is the failure it should be. */
/**
 * What Mingo hands the lib's chat engine besides its transport and history: the link a dialog is copied as, Compact
 * behind its flag, the faces of history rows, the slash-command catalog a card's Display runs, and the engine's own
 * refresh. The engine draws all of them; this pins only that Mingo names them.
 */

import { MingoUserError } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { UseChatEngineConfig } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROVAL_NEEDED_TEXT } from '@/app/components/approvals/approval-approvers';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import { apiClient } from '@/lib/api-client';
import { getQueryClient } from '@/lib/query-client';
import { mingoDialogLink } from '@/lib/routes';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { ticketService } from '../../tickets/services';
import { dialogModelQueryKey } from '../models/dialog-model-api';
import { useMingoModelDraftStore } from '../models/mingo-model-draft-store';
import type { MingoModelSelection } from '../models/use-mingo-model-selection';
import { noteApprovalOutcome, useMingoApprovalRefusalStore } from '../stores/mingo-approval-refusal-store';
import { useMingoCompactionStore } from '../stores/mingo-compaction-store';
import { useMingoUnifiedChatState } from './use-mingo-unified-chat-state';

vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => true,
}));

const { captured, toast, showToast, flags, adminRole, tenantHost, commands, modelSelection } = vi.hoisted(() => ({
  captured: { config: null as UseChatEngineConfig | null },
  toast: vi.fn(),
  showToast: vi.fn(),
  flags: new Map<string, boolean>(),
  adminRole: { gate: 'allowed' as PermissionGate },
  tenantHost: { url: 'https://acme.openframe.ai' },
  commands: [{ id: 'docs', description: 'Docs', primarySourceId: 'openframe-docs', actions: [] }],
  modelSelection: vi.fn<() => MingoModelSelection>(),
}));

vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', async importOriginal => ({
  ...(await importOriginal<object>()),
  useChatEngine: (engineConfig: UseChatEngineConfig) => {
    captured.config = engineConfig;
    return {
      activeDialogId: null,
      messages: [],
      streamingPhase: 'idle',
      isMessagesLoading: false,
      dialogs: [],
      currentContextWindowMaxTokens: 400_000,
    };
  },
  useSlashCommandRegistry: () => ({ commands }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/contexts', () => ({
  useChatRuntime: () => ({ endpoints: { commandsUrl: '/content/api/chat/commands' } }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async () => {
  const { fakeCopyToClipboard } = await import('@/lib/__tests__/fake-copy-to-clipboard');
  return { useToast: () => ({ toast, dismiss: vi.fn() }), useCopyToClipboard: fakeCopyToClipboard(toast) };
});
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  showToast,
}));
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlag: (name: string) => flags.get(name) ?? false }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAdminRoleGate: () => adminRole.gate }));
vi.mock('@/app/hooks/use-ai-model', () => ({ useAiModelStatus: () => ({ aiModel: null }) }));
vi.mock('@/lib/nats/nats-app-config', () => ({
  useNatsAppConfig: () => ({ getWsUrl: () => 'wss://nats.test', onBeforeReconnect: undefined }),
}));
vi.mock('@/lib/runtime-config', () => ({ runtimeEnv: { tenantHostUrl: () => tenantHost.url } }));
vi.mock('./use-mingo-dialog-row-status', () => ({ useMingoDialogRowStatus: () => () => undefined }));
vi.mock('../models/use-mingo-model-selection', () => ({
  useMingoModelSelection: modelSelection,
}));

let container: HTMLDivElement;
let root: Root;
const last: { chat: ReturnType<typeof useMingoUnifiedChatState> | null } = { chat: null };

function Probe() {
  const chat = useMingoUnifiedChatState({ onScreen: true });
  useEffect(() => {
    last.chat = chat;
  });
  return null;
}

function config(): UseChatEngineConfig {
  if (!captured.config) throw new Error('the engine was not configured');
  return captured.config;
}

function render() {
  act(() => root.render(<Probe />));
}

describe('useMingoUnifiedChatState: the engine config', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    flags.clear();
    adminRole.gate = 'allowed';
    modelSelection.mockReturnValue({ gate: 'off', current: null, contextSize: null, menu: null });
    useMingoModelDraftStore.getState().setDraft(null);
    captured.config = null;
    last.chat = null;
    tenantHost.url = 'https://acme.openframe.ai';
    useMingoCompactionStore.setState({ compactingDialogIds: [] });
    useFeatureFlagsStore.getState().reset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    useFeatureFlagsStore.getState().reset();
  });

  it('hands the engine the catalog, the faces of history rows and its refresh', () => {
    render();
    expect(config().slashCommands).toBe(commands);
    expect(config().avatarUrlOf?.('/api/image/a.png')).toMatch(/a\.png$/);
    expect(config().refresh).toMatchObject({
      intervalMs: 60_000,
      awaitingTitleMs: 10_000,
      expectingMs: 10_000,
      expecting: false,
      busyMs: 15_000,
    });
    expect(config().refresh?.allowed).toEqual(expect.any(Function));
  });

  describe('My / All Chats', () => {
    it.each([
      { gate: 'allowed', offered: true },
      { gate: 'loading', offered: true },
      { gate: 'denied', offered: false },
    ] as const)('offers the switch: $offered, for the Owner and Admin gate $gate', ({ gate, offered }) => {
      adminRole.gate = gate;
      render();
      expect(config().dialogScopes).toBe(offered);
    });

    it.each([
      { asked: undefined, sent: 'MY' },
      { asked: 'my', sent: 'MY' },
      { asked: 'all', sent: 'ALL' },
    ] as const)('reads the list as $sent when the engine names $asked', async ({ asked, sent }) => {
      const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ ok: true, status: 200, data: { data: null } });
      render();
      // The answer is not the subject: an empty one rejects.
      await config()
        .history?.fetchDialogs?.({ limit: 20, ...(asked ? { scope: asked } : {}) })
        .catch(() => undefined);
      expect(post).toHaveBeenCalledWith(
        '/chat/graphql',
        expect.objectContaining({
          variables: expect.objectContaining({ filter: expect.objectContaining({ scope: sent }) }),
        }),
      );
    });
  });

  it('says why an approval or a rejection the server refused did not go through', () => {
    render();
    config().onActionError?.('approve', new Error('AI budget exhausted'));
    config().onActionError?.('reject', 'boom');

    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Approval Failed', description: 'AI budget exhausted', variant: 'destructive' }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Rejection Failed', description: 'Unable to resolve request' }),
    );
  });

  it('says who has to approve what the person’s role does not allow', () => {
    adminRole.gate = 'denied';
    render();
    config().onActionError?.('approve', Object.assign(new Error('Access denied'), { code: 'FORBIDDEN' }));

    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ description: APPROVAL_NEEDED_TEXT, variant: 'warning', duration: 5000 }),
    );
  });

  it('keeps a refused Approve by request for the card that edits it, and clears it on the next Approve', async () => {
    render();
    const transport = config().transport as Extract<UseChatEngineConfig['transport'], { approve?: unknown }>;
    const refusal = Object.assign(new Error('This rule is too long, shorten it.'), { code: 'BAD_REQUEST' });
    const resolve = vi.spyOn(ticketService, 'resolveApprovalRequest').mockRejectedValueOnce(refusal);

    await expect(transport.approve?.('req-1')).rejects.toBe(refusal);
    expect(useMingoApprovalRefusalStore.getState().refusals['req-1']).toBe(refusal);

    resolve.mockResolvedValueOnce();
    await transport.approve?.('req-1');
    expect(useMingoApprovalRefusalStore.getState().refusals).not.toHaveProperty('req-1');

    resolve.mockRejectedValueOnce(refusal).mockResolvedValueOnce();
    await expect(transport.approve?.('req-1')).rejects.toBe(refusal);
    await transport.reject?.('req-1');
    expect(useMingoApprovalRefusalStore.getState().refusals).not.toHaveProperty('req-1');
  });

  it('keeps only the newest refusals', () => {
    for (let i = 0; i < 25; i++) noteApprovalOutcome(`req-${i}`, new Error('refused'));
    const ids = Object.keys(useMingoApprovalRefusalStore.getState().refusals);
    expect(ids).toHaveLength(20);
    expect(ids.at(-1)).toBe('req-24');
    expect(ids).not.toContain('req-4');
  });

  it("takes back a message the server refused before storing it, and only such a message's", () => {
    render();
    const refused = config().sendRefused;
    expect(refused?.(new MingoUserError([{ message: 'Files do not fit', code: 'CONTEXT_LIMIT' }]))).toBe(true);
    expect(refused?.(new MingoUserError([{ message: 'Not ready', code: 'NOT_READY', attachmentId: 'a' }]))).toBe(true);
    // The answer that failed to start comes after the message was stored, and a lost connection says nothing.
    expect(refused?.(new MingoUserError([{ message: 'Assistant failed', code: 'AI_ERROR' }]))).toBe(false);
    expect(refused?.(new Error('Request timed out'))).toBe(false);
  });

  it('sends the files the composer handed over by their server ids, and none on a message without', async () => {
    const sendMessage = vi.spyOn(ticketService, 'sendMessage').mockResolvedValue();
    render();
    const transport = config().transport as Extract<UseChatEngineConfig['transport'], { publish: unknown }>;

    await transport.publish('', {
      dialogId: 'd-1',
      openframeAttachments: [{ id: 'att_1', name: 'disk.log', mediaType: 'text/plain' }],
    });
    expect(sendMessage).toHaveBeenLastCalledWith(
      'd-1',
      '',
      'ADMIN_AI_CHAT',
      expect.objectContaining({ attachmentIds: ['att_1'] }),
    );

    await transport.publish('hi', { dialogId: 'd-1' });
    expect(sendMessage).toHaveBeenLastCalledWith(
      'd-1',
      'hi',
      'ADMIN_AI_CHAT',
      expect.objectContaining({ attachmentIds: undefined }),
    );
  });

  it("names the playbook a message starts while its flag is on, and always sends a form's answers", async () => {
    const sendMessage = vi.spyOn(ticketService, 'sendMessage').mockResolvedValue();
    render();
    const transport = config().transport as Extract<UseChatEngineConfig['transport'], { publish: unknown }>;
    const command = { ref: '/slow-device', start: 'command' as const };

    useFeatureFlagsStore.getState().setFlags([{ name: 'mingo-playbooks', enabled: false }]);
    await transport.publish('/slow-device', { dialogId: 'd-1', playbook: command });
    expect(sendMessage.mock.lastCall?.[3]).toMatchObject({ playbook: undefined });
    await transport.publish('/slow-device', { dialogId: 'd-1', playbook: { ...command, inputs: { reason: 'Slow' } } });
    expect(sendMessage.mock.lastCall?.[3]).toMatchObject({
      playbook: { ref: '/slow-device', inputs: [{ name: 'reason', value: 'Slow' }] },
    });

    useFeatureFlagsStore.getState().setFlags([{ name: 'mingo-playbooks', enabled: true }]);
    await transport.publish('/slow-device', { dialogId: 'd-1', playbook: command });
    expect(sendMessage.mock.lastCall?.[3]).toMatchObject({ playbook: { ref: '/slow-device' } });
  });

  it("asks each history page for the messages' files only while their flag is on", async () => {
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValue({ ok: true, status: 200, data: { data: { messages: null } } });
    render();
    const read = () => {
      const readPage = config().history?.fetchDialogMessages;
      if (!readPage) throw new Error('the history has no page read');
      return readPage({ dialogId: 'd-1' });
    };
    const askedFiles = () => /attachments \{/.test((post.mock.calls.at(-1)?.[1] as { query: string }).query);

    useFeatureFlagsStore.getState().setFlags([]);
    await read();
    expect(askedFiles()).toBe(false);

    useFeatureFlagsStore.getState().setFlags([{ name: 'mingo-chat-attachments', enabled: true }]);
    await read();
    expect(askedFiles()).toBe(true);
  });

  it('holds a history page until the flags answer, so the first page asks for the files too', async () => {
    const post = vi
      .spyOn(apiClient, 'post')
      .mockResolvedValue({ ok: true, status: 200, data: { data: { messages: null } } });
    render();
    const readPage = config().history?.fetchDialogMessages;
    if (!readPage) throw new Error('the history has no page read');

    const page = readPage({ dialogId: 'd-1' });
    await Promise.resolve();
    expect(post).not.toHaveBeenCalled();

    useFeatureFlagsStore.getState().setFlags([{ name: 'mingo-chat-attachments', enabled: true }]);
    await page;
    expect((post.mock.calls.at(-1)?.[1] as { query: string }).query).toMatch(/attachments \{/);
  });

  describe("the open dialog's record", () => {
    const recordReads = (post: { mock: { calls: unknown[][] } }) =>
      post.mock.calls
        .map(([, body]) => (body as { query: string }).query)
        .filter(query => /query GetDialog\(/.test(query));
    const readRecord = (dialogId: string) => {
      const read = config().history?.fetchDialog;
      if (!read) throw new Error('the history has no record read');
      return read(dialogId);
    };

    it("asks for the chat's file count only while the files' flag is on", async () => {
      const post = vi.spyOn(apiClient, 'post').mockResolvedValue({
        ok: true,
        status: 200,
        data: { data: { dialog: { id: 'd-1', title: 'Disk', attachmentCount: 7 } } },
      });
      render();

      useFeatureFlagsStore.getState().setFlags([]);
      await readRecord('d-1');
      expect(recordReads(post).at(-1)).not.toMatch(/attachmentCount/);

      useFeatureFlagsStore.getState().setFlags([{ name: 'mingo-chat-attachments', enabled: true }]);
      const record = await readRecord('d-1');
      expect(recordReads(post).at(-1)).toMatch(/attachmentCount/);
      expect(record?.dialog.attachmentCount).toBe(7);
    });

    it('holds the read until the flags answer, so a cold start asks for the count too', async () => {
      const post = vi
        .spyOn(apiClient, 'post')
        .mockResolvedValue({ ok: true, status: 200, data: { data: { dialog: { id: 'd-1', title: 'Disk' } } } });
      render();

      const record = readRecord('d-1');
      await Promise.resolve();
      expect(post).not.toHaveBeenCalled();

      useFeatureFlagsStore.getState().setFlags([{ name: 'mingo-chat-attachments', enabled: true }]);
      await record;
      expect(recordReads(post).at(-1)).toMatch(/attachmentCount/);
    });
  });

  it("creates a new chat on the draft's model behind its flag, then lets the draft go", async () => {
    const createDialog = vi.spyOn(ticketService, 'createDialog').mockResolvedValue('d-new');
    const gpt = { provider: 'OPENAI' as const, modelName: 'gpt-5.5', displayName: 'GPT-5.5' };
    useMingoModelDraftStore.setState({ draft: gpt });

    render();
    await act(async () => {
      await config().history?.createDialog?.({});
    });
    expect(createDialog).toHaveBeenLastCalledWith({ agentType: 'ADMIN' });
    expect(useMingoModelDraftStore.getState().draft).toEqual(gpt);

    flags.set('ai-mingo-chat-model-selection', true);
    render();
    await act(async () => {
      await config().history?.createDialog?.({});
    });
    expect(createDialog).toHaveBeenLastCalledWith({
      agentType: 'ADMIN',
      model: { provider: 'OPENAI', modelName: 'gpt-5.5' },
    });
    expect(useMingoModelDraftStore.getState().draft).toBeNull();
    expect(getQueryClient().getQueryData(dialogModelQueryKey('d-new'))).toMatchObject({ effectiveModel: gpt });
  });

  it('uses the incident mutation only for the incident mention from a Fix with Mingo draft', async () => {
    const createDialog = vi.spyOn(ticketService, 'createDialog').mockResolvedValue('d-new');
    const getOrCreateIncidentDialog = vi
      .spyOn(ticketService, 'getOrCreateIncidentDialog')
      .mockResolvedValue('d-shared');
    const mention = { type: 'INSIGHT', id: 'incident-1', label: 'Disk full' };
    const fixMention = { ...mention, openIncidentDialog: true };
    const draft = { provider: 'OPENAI' as const, modelName: 'gpt-5.5', displayName: 'GPT-5.5' };
    flags.set('ai-mingo-chat-model-selection', true);
    useMingoModelDraftStore.getState().setDraft(draft);
    render();

    await expect(
      config().history?.createDialog?.({ firstMessage: 'Investigate', sendOptions: { contextItems: [fixMention] } }),
    ).resolves.toEqual({ dialogId: 'd-shared' });
    expect(getOrCreateIncidentDialog).toHaveBeenCalledWith({
      incidentId: 'incident-1',
      model: { provider: draft.provider, modelName: draft.modelName },
    });
    expect(createDialog).not.toHaveBeenCalled();
    expect(getQueryClient().getQueryData(dialogModelQueryKey('d-shared'))).toBeUndefined();
    expect(useMingoModelDraftStore.getState().draft).toBeNull();

    await expect(
      config().history?.createDialog?.({ firstMessage: 'New chat', sendOptions: { contextItems: [mention] } }),
    ).resolves.toEqual({ dialogId: 'd-new' });
    expect(createDialog).toHaveBeenCalledWith({ agentType: 'ADMIN', insightId: 'incident-1' });
    expect(getOrCreateIncidentDialog).toHaveBeenCalledTimes(1);
  });

  it('caches the model sent at creation and keeps a newer draft pick', async () => {
    const pending = Promise.withResolvers<string>();
    const createDialog = vi.spyOn(ticketService, 'createDialog').mockReturnValueOnce(pending.promise);
    const sent = { provider: 'OPENAI' as const, modelName: 'gpt-5.5', displayName: 'GPT-5.5' };
    const nextDraft = { provider: 'ANTHROPIC' as const, modelName: 'claude-sonnet-5', displayName: 'Claude Sonnet 5' };
    flags.set('ai-mingo-chat-model-selection', true);
    useMingoModelDraftStore.getState().setDraft(sent);
    render();

    await act(async () => {
      const creation = config().history?.createDialog?.({});
      useMingoModelDraftStore.getState().setDraft(nextDraft);
      pending.resolve('d-creating');
      await creation;
    });

    expect(createDialog).toHaveBeenCalledWith({
      agentType: 'ADMIN',
      model: { provider: sent.provider, modelName: sent.modelName },
    });
    expect(getQueryClient().getQueryData(dialogModelQueryKey('d-creating'))).toMatchObject({
      model: sent,
      effectiveModel: sent,
    });
    expect(useMingoModelDraftStore.getState().draft).toBe(nextDraft);
  });

  it('shows the draft model without the engine budget for another model', () => {
    render();
    expect(last.chat?.state.currentContextWindowMaxTokens).toBe(400_000);

    const current = { provider: 'OPENAI' as const, modelName: 'gpt-5.5', displayName: 'GPT-5.5' };
    modelSelection.mockReturnValue({ gate: 'on', current, contextSize: null, menu: null });
    render();

    expect(last.chat?.state.currentModelLabel).toBe(current.displayName);
    expect(last.chat?.state.currentContextWindowMaxTokens).toBeNull();
  });

  it('offers Compact behind its flag, and says when one is already running', async () => {
    render();
    expect(config().history?.compactDialog).toBeUndefined();

    flags.set('mingo-compact-memory', true);
    render();
    const compactDialog = config().history?.compactDialog;
    await act(async () => {
      await compactDialog?.('d-1');
      await compactDialog?.('d-1');
    });

    expect(useMingoCompactionStore.getState().compactingDialogIds).toEqual(['d-1']);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith({ title: 'Already compacting this chat' });
  });

  it('hands the counter its Usage panel only behind its flag', () => {
    render();
    expect(last.chat?.state.usagePanel).toBeNull();

    flags.set('mingo-chat-usage', true);
    render();
    expect(last.chat?.state.usagePanel).toEqual(expect.objectContaining({ context: expect.any(Object) }));
  });

  it('copies the canonical link on the tenant host', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render();

    await act(async () => {
      config().copyDialogLink?.({ id: 'd-1', title: 'Backups' });
    });

    expect(writeText).toHaveBeenCalledWith(`https://acme.openframe.ai${mingoDialogLink('d-1')}`);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Link copied' }));
  });

  it('shows the link in the toast when the clipboard refuses it, so it can still be copied by hand', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) } });
    render();

    await act(async () => {
      config().copyDialogLink?.({ id: 'd-1', title: 'Backups' });
    });

    expect(toast).toHaveBeenCalledWith({
      title: "Couldn't copy the link",
      description: `https://acme.openframe.ai${mingoDialogLink('d-1')}`,
      variant: 'destructive',
    });
  });

  it('copies nothing from a shell origin (capacitor://, tauri://): such a link is dead off the device', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    tenantHost.url = 'capacitor://localhost';
    render();

    await act(async () => {
      config().copyDialogLink?.({ id: 'd-1', title: 'Backups' });
    });

    expect(writeText).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't copy the link", variant: 'destructive' }),
    );
  });
});
