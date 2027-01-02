/* oxlint-disable no-unsafe-optional-chaining -- `(value?.field as Type).other` throws when `value` is missing, and in
 * a test that is the failure it should be. */
/**
 * `sendMessage` carries the page a Mingo message was sent from (`currentPage`) and the
 * list on it (`currentList`) beside the entity context, and nothing it was not given. With files it asks which file
 * a refusal is about, and throws that refusal with its code and file.
 */
import {
  MINGO_RESOLVE_APPROVAL_REQUEST_MUTATION,
  MINGO_SEND_MESSAGE_MUTATION,
  MINGO_SEND_MESSAGE_WITH_FILES_MUTATION,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_FILE_REQUEST_TIMEOUT_MS } from '../constants';
import { ticketService } from './index';

const spies = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock('@/lib/api-client', () => ({
  apiClient: { post: spies.post, put: vi.fn(), get: vi.fn() },
  REQUEST_TIMEOUT_MS: 30_000,
}));

function sentQuery(): string {
  return (spies.post.mock.calls.at(-1)?.[1] as { query: string }).query;
}

function sentInput(): Record<string, unknown> {
  const body = spies.post.mock.calls.at(-1)?.[1] as { variables: { input: Record<string, unknown> } };
  return body.variables.input;
}

describe('ticketService.sendMessage', () => {
  beforeEach(() => {
    spies.post.mockReset();
    spies.post.mockResolvedValue({ ok: true, data: { data: { sendMessage: { userErrors: [] } } } });
  });

  it('sends the page and its list', async () => {
    await ticketService.sendMessage('d-1', 'Give me an overview of this page', 'ADMIN_AI_CHAT', {
      currentPage: { kind: 'LIST', title: 'Devices' },
      currentList: { module: 'DEVICES', filters: [{ field: 'statuses', values: ['OFFLINE'] }] },
    });

    expect(sentInput()).toEqual({
      dialogId: 'd-1',
      content: 'Give me an overview of this page',
      chatType: 'ADMIN_AI_CHAT',
      currentPage: { kind: 'LIST', title: 'Devices' },
      currentList: { module: 'DEVICES', filters: [{ field: 'statuses', values: ['OFFLINE'] }] },
    });
  });

  it('sends the playbook a message starts, and nothing when it starts none', async () => {
    const playbook = { ref: '/slow-device', inputs: [{ name: 'reason', value: 'Slow' }] };
    await ticketService.sendMessage('d-1', '/slow-device', 'ADMIN_AI_CHAT', { playbook });
    expect(sentInput()).toMatchObject({ content: '/slow-device', playbook });

    await ticketService.sendMessage('d-1', 'hi', 'ADMIN_AI_CHAT', {});
    expect(sentInput()).not.toHaveProperty('playbook');
  });

  it("sends a message's files by their ids, also with no text", async () => {
    await ticketService.sendMessage('d-1', '', 'ADMIN_AI_CHAT', { attachmentIds: ['att_1', 'att_2'] });

    expect(sentInput()).toEqual({
      dialogId: 'd-1',
      content: '',
      chatType: 'ADMIN_AI_CHAT',
      attachmentIds: ['att_1', 'att_2'],
    });
  });

  it('sends no file field for a message without files', async () => {
    await ticketService.sendMessage('d-1', 'hi', 'ADMIN_AI_CHAT', { attachmentIds: [] });

    expect(sentInput()).not.toHaveProperty('attachmentIds');
    expect(sentQuery()).toBe(MINGO_SEND_MESSAGE_MUTATION);
  });

  it('asks which file a refusal is about, and waits for the server to read the files, only with files', async () => {
    await ticketService.sendMessage('d-1', '', 'ADMIN_AI_CHAT', { attachmentIds: ['att_1'] });
    expect(sentQuery()).toBe(MINGO_SEND_MESSAGE_WITH_FILES_MUTATION);
    expect(spies.post.mock.calls.at(-1)?.[2]).toEqual({ timeoutMs: CHAT_FILE_REQUEST_TIMEOUT_MS });

    await ticketService.sendMessage('d-1', 'hi', 'ADMIN_AI_CHAT');
    expect(sentQuery()).toBe(MINGO_SEND_MESSAGE_MUTATION);
    expect(spies.post.mock.calls.at(-1)?.[2]).toBeUndefined();
  });

  it("throws the server's refusal of a file with its code and the file's id", async () => {
    spies.post.mockResolvedValue({
      ok: true,
      data: {
        data: {
          sendMessage: {
            userErrors: [{ field: null, message: 'Attachment not found', code: 'NOT_FOUND', attachmentId: 'att_2' }],
          },
        },
      },
    });

    await expect(
      ticketService.sendMessage('d-1', '', 'ADMIN_AI_CHAT', { attachmentIds: ['att_1', 'att_2'] }),
    ).rejects.toMatchObject({ message: 'Attachment not found', code: 'NOT_FOUND', attachmentId: 'att_2' });
  });

  it('sends neither without them: a server without the fields still takes the message', async () => {
    await ticketService.sendMessage('d-1', 'hi', 'CLIENT_CHAT');

    expect(sentInput()).toEqual({ dialogId: 'd-1', content: 'hi', chatType: 'CLIENT_CHAT' });
  });

  it('sends a Windows profile file as a separate field on the explicitly initiated check', async () => {
    const windowsMdmProfileXml = '<Replace><Item /></Replace>';
    await ticketService.sendMessage('check-1', 'Check this file', 'ADMIN_AI_CHAT', {
      windowsMdmProfileXml,
      currentPage: { kind: 'OTHER', title: 'New Configuration Profile' },
    });

    expect(sentInput()).toEqual({
      dialogId: 'check-1',
      content: 'Check this file',
      chatType: 'ADMIN_AI_CHAT',
      windowsMdmProfileXml,
      currentPage: { kind: 'OTHER', title: 'New Configuration Profile' },
    });

    await ticketService.sendMessage('next-1', 'Summarize this page', 'ADMIN_AI_CHAT');
    expect(sentInput()).not.toHaveProperty('windowsMdmProfileXml');
  });
});

describe('ticketService.resolveApprovalRequest', () => {
  const options = {
    ruleScope: 'SESSION' as const,
    toolCallInputs: [{ forget: { toolExecutionRequestId: 'call-1', entryIds: ['entry-1'] } }],
  };

  beforeEach(() => {
    spies.post.mockReset();
    spies.post.mockResolvedValue({ ok: true, data: { data: { resolveApprovalRequest: { userErrors: [] } } } });
  });

  it('forwards the selected approval scope and edited tool inputs', async () => {
    await ticketService.resolveApprovalRequest('request-1', true, options);
    expect(sentQuery()).toBe(MINGO_RESOLVE_APPROVAL_REQUEST_MUTATION);
    expect(sentInput()).toEqual({ id: 'request-1', approve: true, ...options });
  });

  it('omits optional Memory fields from a rejection and a plain approval', async () => {
    await ticketService.resolveApprovalRequest('request-1', false, options);
    expect(sentInput()).toEqual({ id: 'request-1', approve: false });

    await ticketService.resolveApprovalRequest('request-2', true);
    expect(sentInput()).toEqual({ id: 'request-2', approve: true });
  });

  it("sends the PC's name typed on a Mingo wipe as its confirmation, and never with a rejection", async () => {
    await ticketService.resolveApprovalRequest('request-1', true, { confirmation: 'Reception PC' });
    expect(sentInput()).toEqual({ id: 'request-1', approve: true, confirmation: 'Reception PC' });

    await ticketService.resolveApprovalRequest('request-2', false, { confirmation: 'Reception PC' });
    expect(sentInput()).toEqual({ id: 'request-2', approve: false });
  });

  it('says which request a refusal is about, beside its code', async () => {
    spies.post.mockResolvedValue({
      ok: true,
      data: { data: null, errors: [{ message: 'Access denied', extensions: { code: 'FORBIDDEN' } }] },
    });
    await expect(ticketService.resolveApprovalRequest('request-1', true)).rejects.toMatchObject({
      message: 'Access denied',
      code: 'FORBIDDEN',
      approvalRequestId: 'request-1',
    });
  });
});
