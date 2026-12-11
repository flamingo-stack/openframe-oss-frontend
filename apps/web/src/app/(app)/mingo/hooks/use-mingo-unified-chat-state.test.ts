import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMingoSheetStore } from '@/app/components/mingo-shell/mingo-sheet-store';
import { useMingoContextStore } from '../stores/mingo-context-store';
import type { MingoDialogRow } from '../stores/mingo-dialog-rows-store';
import { awaitsOwnReply, snapshotSendContext } from './use-mingo-unified-chat-state';

vi.mock('../models/use-mingo-model-pricing', () => ({ useMingoModelPricing: vi.fn() }));

/**
 * The rail's scope is a filter over the LIST, but a dialog can arrive without going
 * through the list — a shared link or a notification tap. These pin the one direction
 * the reconciliation is allowed to move in, and the two cases that must NOT move it.
 */
describe('snapshotSendContext', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    useMingoContextStore.setState({ openView: null, recentViews: [] });
    useMingoSheetStore.setState({ lastPage: null, openerDialogId: null });
  });

  it('carries the page on screen and the filters in its URL', () => {
    window.history.replaceState(null, '', '/devices/?connectivity=OFFLINE');

    expect(snapshotSendContext()).toMatchObject({
      currentPage: { kind: 'LIST', title: 'Devices' },
      currentList: { module: 'DEVICES', filters: [{ field: 'connectivity', values: ['OFFLINE'] }] },
    });
  });

  it('carries the page a chat page was opened from', () => {
    window.history.replaceState(null, '', '/mingo/chat/?id=d-1');
    useMingoSheetStore.setState({ lastPage: '/settings/?tab=api-keys' });

    expect(snapshotSendContext().currentPage).toEqual({ kind: 'SETTINGS', title: 'Settings', section: 'api-keys' });
  });

  describe("on a chat page opened from an incident's page", () => {
    const INCIDENT = {
      type: 'INSIGHT' as const,
      id: 'ins-1',
      label: 'Disk full',
      page: { path: '/incidents/details', id: 'i-1' },
    };
    const SCRIPT = { type: 'SCRIPT' as const, id: 's-1', label: 'Cleanup' };
    const onChat = (dialogId: string) => {
      window.history.replaceState(null, '', `/mingo/chat/?id=${dialogId}`);
      useMingoContextStore.setState({ openView: null, recentViews: [INCIDENT, SCRIPT] });
      useMingoSheetStore.setState({ lastPage: '/incidents/details/?id=i-1', openerDialogId: 'd-1' });
    };

    it('carries the incident as the current view, for the chat it was opened with, and not as a recent one too', () => {
      onChat('d-1');
      expect(snapshotSendContext(undefined, 'd-1')).toMatchObject({
        currentPage: { kind: 'ENTITY', title: 'Incident: Disk full' },
        openView: { type: 'INSIGHT', id: 'ins-1' },
        recentViews: [{ type: 'SCRIPT', id: 's-1' }],
      });
    });

    it('carries no record and no ENTITY for another chat opened there, nor once the incident was taken out', () => {
      onChat('d-2');
      expect(snapshotSendContext(undefined, 'd-2')).toMatchObject({
        currentPage: { kind: 'OTHER', title: 'Incidents' },
        openView: undefined,
      });
      onChat('d-1');
      useMingoContextStore.getState().removeView({ type: 'INSIGHT', id: 'ins-1' });
      expect(snapshotSendContext(undefined, 'd-1')).toMatchObject({
        currentPage: { kind: 'OTHER', title: 'Incidents' },
        openView: undefined,
      });
    });
  });

  it("on a phone, carries from Mingo's home the page the chat list was opened over", () => {
    const matchMedia = window.matchMedia;
    // Narrower than md: no query matches.
    window.matchMedia = ((query: string) => ({ matches: false, media: query })) as typeof window.matchMedia;
    try {
      window.history.replaceState(null, '', '/mingo/');
      useMingoSheetStore.setState({ lastPage: '/devices/', newChatPage: '/devices/?connectivity=OFFLINE' });
      expect(snapshotSendContext()).toMatchObject({
        currentPage: { kind: 'LIST', title: 'Devices' },
        currentList: { module: 'DEVICES', filters: [{ field: 'connectivity', values: ['OFFLINE'] }] },
      });
    } finally {
      window.matchMedia = matchMedia;
      useMingoSheetStore.setState({ newChatPage: null });
    }
  });

  it("names an entity's page after the open view and carries the picker's selection", () => {
    window.history.replaceState(null, '', '/devices/details/?id=m-1');
    useMingoContextStore.setState({ openView: { type: 'DEVICE', id: 'm-1', label: 'MacBook' } });

    expect(snapshotSendContext({ contextItems: [{ type: 'SCRIPT', id: 's-1', label: 'Cleanup' }] })).toMatchObject({
      currentPage: { kind: 'ENTITY', title: 'Device: MacBook' },
      openView: { type: 'DEVICE', id: 'm-1' },
      contextItems: [{ type: 'SCRIPT', id: 's-1', label: 'Cleanup' }],
    });
  });
});

describe('awaitsOwnReply', () => {
  const row = (fields: Partial<MingoDialogRow>): MingoDialogRow => ({
    streaming: false,
    awaitingApproval: false,
    createdAt: '2026-11-13T10:00:00Z',
    nodeId: 'global',
    unread: 0,
    ...fields,
  });

  it("is true while one of the viewer's own chats is being answered", () => {
    const rows = new Map([
      ['d-1', row({ ownerUserId: 'u-1' })],
      ['d-2', row({ ownerUserId: 'u-1', streaming: true })],
    ]);
    expect(awaitsOwnReply(rows, 'u-1')).toBe(true);
  });

  it("is false for another admin's chat, an idle list, and before the viewer is known", () => {
    const others = new Map([['d-1', row({ ownerUserId: 'u-2', streaming: true })]]);
    expect(awaitsOwnReply(others, 'u-1')).toBe(false);
    expect(awaitsOwnReply(new Map([['d-1', row({ ownerUserId: 'u-1' })]]), 'u-1')).toBe(false);
    expect(awaitsOwnReply(new Map([['d-1', row({ streaming: true })]]), undefined)).toBe(false);
  });
});
