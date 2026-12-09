import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMingoSheetStore } from '@/app/components/mingo-shell/mingo-sheet-store';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { MDM_PROFILE_CONTEXT_KIND } from '../context/context-types';
import { useMingoContextStore } from '../stores/mingo-context-store';
import type { MingoDialogRow } from '../stores/mingo-dialog-rows-store';
import { awaitsOwnReply, snapshotSendContext } from './use-mingo-unified-chat-state';

vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => true,
}));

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
    useMingoSheetStore.setState({ lastPage: null });
    useFeatureFlagsStore.getState().reset();
  });

  it('omits saved profile context until Windows MDM profiles are enabled', () => {
    const profile = { type: MDM_PROFILE_CONTEXT_KIND, id: 'profile-1', label: 'Camera' } as const;
    const device = { type: 'DEVICE' as const, id: 'device-1', label: 'PC' };
    window.history.replaceState(null, '', '/monitoring/profiles/details/?id=profile-1');
    useMingoContextStore.setState({ openView: profile, recentViews: [profile, device] });

    expect(snapshotSendContext({ contextItems: [profile, device] })).toMatchObject({
      currentList: { module: 'POLICIES' },
      contextItems: [device],
      openView: undefined,
      recentViews: [{ type: 'DEVICE', id: 'device-1' }],
    });

    useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]);
    expect(snapshotSendContext({ contextItems: [profile] })).toMatchObject({
      contextItems: [profile],
      openView: { type: MDM_PROFILE_CONTEXT_KIND, id: 'profile-1' },
    });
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
