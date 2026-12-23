import { afterEach, describe, expect, it, vi } from 'vitest';
import { authSessionQueryKey, type MeResponse } from '@/app/(auth)/auth/hooks/use-auth-session';
import { useMingoSheetStore } from '@/app/components/mingo-shell/mingo-sheet-store';
import { getQueryClient } from '@/lib/query-client';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { AUDIT_EVENT_CONTEXT_KIND, MDM_PROFILE_CONTEXT_KIND } from '../context/context-types';
import { useMingoContextStore } from '../stores/mingo-context-store';
import type { MingoDialogRow } from '../stores/mingo-dialog-rows-store';
import { awaitsOwnReply, playbookInputOf, snapshotSendContext } from './use-mingo-unified-chat-state';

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
    useMingoSheetStore.setState({ lastPage: null, openerDialogId: null });
    useFeatureFlagsStore.getState().reset();
    getQueryClient().removeQueries({ queryKey: authSessionQueryKey });
  });

  /** `/me` of a person on a backend that runs roles. */
  const signIn = (permissions: string[]) => {
    const me: MeResponse = { authenticated: true, features: { roles: true }, permissions };
    getQueryClient().setQueryData(authSessionQueryKey, me);
  };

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

  it('only carries the profile as the opener for its own chat with MDM enabled', () => {
    const profile = {
      type: MDM_PROFILE_CONTEXT_KIND,
      id: 'profile-1',
      label: 'Camera',
      page: { path: '/monitoring/profiles/details', id: 'profile-1' },
    } as const;
    window.history.replaceState(null, '', '/mingo/chat/?id=d-1');
    useMingoSheetStore.setState({ lastPage: '/monitoring/profiles/details/?id=profile-1', openerDialogId: 'd-1' });
    useMingoContextStore.setState({ openView: null, recentViews: [profile] });

    expect(snapshotSendContext(undefined, 'd-1')).toMatchObject({
      currentList: { module: 'POLICIES' },
      openView: undefined,
      recentViews: [],
    });

    useFeatureFlagsStore.getState().setFlags([{ name: 'windows-mdm-profiles', enabled: true }]);
    expect(snapshotSendContext(undefined, 'd-1')).toMatchObject({
      currentPage: { kind: 'ENTITY' },
      openView: { type: MDM_PROFILE_CONTEXT_KIND, id: 'profile-1' },
      recentViews: [],
    });
    expect(snapshotSendContext(undefined, 'd-2')).toMatchObject({
      currentPage: { kind: 'OTHER' },
      openView: undefined,
      recentViews: [{ type: MDM_PROFILE_CONTEXT_KIND, id: 'profile-1' }],
    });
  });

  it("carries an audit event as its page's current view, and none anywhere while the audit log is off", () => {
    const auditEvent = { type: AUDIT_EVENT_CONTEXT_KIND, id: 'ev-1', label: 'Script run' } as const;
    const earlier = { type: AUDIT_EVENT_CONTEXT_KIND, id: 'ev-0', label: 'Login' } as const;
    signIn(['AUDIT_LOG_VIEW']);
    window.history.replaceState(null, '', '/logs-page/audit-event/?id=ev-1');
    useMingoContextStore.setState({ openView: auditEvent, recentViews: [earlier] });

    expect(snapshotSendContext()).toMatchObject({
      currentPage: { kind: 'OTHER' },
      openView: undefined,
      recentViews: [],
    });

    useFeatureFlagsStore.getState().setFlags([
      { name: 'audit-log', enabled: true },
      { name: 'data-table-grid', enabled: true },
    ]);
    expect(snapshotSendContext()).toMatchObject({
      currentPage: { kind: 'ENTITY', title: 'Audit event: Script run' },
      openView: { type: 'AUDIT_EVENT', id: 'ev-1' },
      recentViews: [{ type: 'AUDIT_EVENT', id: 'ev-0' }],
    });
  });

  it('carries no audit event for a person without View on the audit log, once roles are on', () => {
    const earlier = { type: AUDIT_EVENT_CONTEXT_KIND, id: 'ev-0', label: 'Login' } as const;
    const flags = [
      { name: 'audit-log', enabled: true },
      { name: 'data-table-grid', enabled: true },
    ];
    window.history.replaceState(null, '', '/devices/');
    useMingoContextStore.setState({ recentViews: [earlier] });
    signIn(['DEVICES_VIEW']);

    useFeatureFlagsStore.getState().setFlags([...flags, { name: 'roles', enabled: true }]);
    expect(snapshotSendContext()).toMatchObject({ recentViews: [] });

    useFeatureFlagsStore.getState().setFlags(flags);
    expect(snapshotSendContext()).toMatchObject({ recentViews: [{ type: 'AUDIT_EVENT', id: 'ev-0' }] });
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

describe('playbookInputOf', () => {
  const ref = '/move-device [Front desk](record://device/machine-1)';

  it("sends a form's answers whether or not the playbooks flag is on: without them the form is asked again", () => {
    useFeatureFlagsStore.setState({ flags: { 'mingo-playbooks': false }, isLoaded: true });
    expect(playbookInputOf({ ref, inputs: { customer: '[Acme](record://organization/org-1)' } })).toEqual({
      ref,
      inputs: [{ name: 'customer', value: '[Acme](record://organization/org-1)' }],
    });
  });

  it('names the playbook of a chip only while the flag is on', () => {
    useFeatureFlagsStore.setState({ flags: { 'mingo-playbooks': false }, isLoaded: true });
    expect(playbookInputOf({ ref })).toBeUndefined();
    useFeatureFlagsStore.setState({ flags: { 'mingo-playbooks': true }, isLoaded: true });
    expect(playbookInputOf({ ref })).toEqual({ ref });
  });

  it("keeps a chip's answers back while the flag is off", () => {
    const chip = { ref, start: 'chip' as const, inputs: { device: '[PC](record://device/machine-1)' } };
    useFeatureFlagsStore.setState({ flags: { 'mingo-playbooks': false }, isLoaded: true });
    expect(playbookInputOf(chip)).toBeUndefined();
    useFeatureFlagsStore.setState({ flags: { 'mingo-playbooks': true }, isLoaded: true });
    expect(playbookInputOf(chip)).toEqual({
      ref,
      inputs: [{ name: 'device', value: '[PC](record://device/machine-1)' }],
    });
  });
});
