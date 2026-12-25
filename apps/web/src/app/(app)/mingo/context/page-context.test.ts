/**
 * What Mingo is told about the page a message is sent from: its kind and name, and on
 * a list, the list and the filters in its URL.
 */
import { describe, expect, it } from 'vitest';
import {
  isMingoHomeHref,
  messagePageContext,
  openerView,
  PAGE_CONTEXT_LIMITS,
  pageContextHref,
  resolvePageContext,
  viewPageOf,
} from './page-context';

const MACBOOK = { type: 'DEVICE' as const, id: 'm-1', label: 'MacBook' };
const SCRIPT_RUN = {
  type: 'AUDIT_EVENT' as const,
  id: 'ev-1',
  label: 'Script run',
  page: { path: '/logs-page/audit-event', id: 'ev-1' },
};

describe('resolvePageContext', () => {
  it("names Mingo's own pages", () => {
    expect(resolvePageContext('/dashboard/', null)).toEqual({ currentPage: { kind: 'HOME', title: 'Dashboard' } });
    expect(resolvePageContext('/mingo/', null)).toEqual({ currentPage: { kind: 'HOME', title: 'New chat' } });
    expect(resolvePageContext('/mingo/archive/', null).currentPage).toEqual({
      kind: 'CHAT_ARCHIVE',
      title: 'Chat Archive',
    });
    expect(resolvePageContext('/approvals/', null).currentPage).toEqual({
      kind: 'NEEDS_APPROVAL',
      title: 'Needs approval',
    });
  });

  it('sends a list with the filters and search in its URL, OR within a field', () => {
    expect(resolvePageContext('/devices/?statuses=MANAGED&statuses=PENDING&search=mac&viewMode=grid', null)).toEqual({
      currentPage: { kind: 'LIST', title: 'Devices' },
      currentList: {
        module: 'DEVICES',
        filters: [{ field: 'statuses', values: ['MANAGED', 'PENDING'] }],
        search: 'mac',
      },
    });
  });

  it("tells Mingo an old link's ONLINE and OUTDATED statuses as the Devices list reads them", () => {
    // ONLINE is Managed (the list's default, so no status pick) and online; OUTDATED is the outdated-client flag.
    expect(resolvePageContext('/devices/?statuses=ONLINE&statuses=OUTDATED&sort=clientOutdated', null)).toEqual({
      currentPage: { kind: 'LIST', title: 'Devices' },
      currentList: {
        module: 'DEVICES',
        filters: [
          { field: 'connectivity', values: ['ONLINE'] },
          { field: 'clientOutdated', values: ['true'] },
        ],
      },
    });
  });

  it('tells Mingo no status the Devices list ignores: one it does not offer, or exactly its default', () => {
    expect(resolvePageContext('/devices/?statuses=PENDING_DELETION', null).currentList?.filters).toEqual([]);
    expect(resolvePageContext('/devices/?statuses=MANAGED', null).currentList?.filters).toEqual([]);
  });

  it('tells Mingo only what narrows the Trash: no connectivity or agent version, no status it does not offer', () => {
    expect(
      resolvePageContext(
        '/devices/trash/?agentVersion=OUTDATED&connectivity=ONLINE&statuses=MANAGED&statuses=DELETED&osTypes=MACOS',
        null,
      ),
    ).toEqual({
      currentPage: { kind: 'LIST', title: 'Devices', section: 'trash' },
      currentList: {
        module: 'DEVICES',
        filters: [
          { field: 'statuses', values: ['DELETED'] },
          { field: 'osTypes', values: ['MACOS'] },
        ],
      },
    });
    expect(resolvePageContext('/devices/trash/?agentVersion=OUTDATED', null).currentList?.filters).toEqual([]);
  });

  it("tells Mingo the Devices list's Agent version picks as clientOutdated", () => {
    expect(resolvePageContext('/devices/?agentVersion=OUTDATED', null)?.currentList?.filters).toEqual([
      { field: 'clientOutdated', values: ['true'] },
    ]);
    expect(
      resolvePageContext('/devices/?statuses=PENDING&agentVersion=UP_TO_DATE', null)?.currentList?.filters,
    ).toEqual([
      { field: 'statuses', values: ['PENDING'] },
      { field: 'clientOutdated', values: ['false'] },
    ]);
  });

  it('sends an unfiltered list with no filters', () => {
    expect(resolvePageContext('/scripts/schedules/', null)).toEqual({
      currentPage: { kind: 'LIST', title: 'Schedules' },
      currentList: { module: 'SCRIPT_SCHEDULES', filters: [] },
    });
  });

  it('leaves out what orders a list rather than narrows it', () => {
    const { currentList } = resolvePageContext('/tickets/?sortDir=asc&viewMode=table&unread=true', null);
    expect(currentList).toEqual({ module: 'TICKETS', filters: [{ field: 'unread', values: ['true'] }] });
  });

  it("takes a tab that narrows the list as a filter, the page's default when the URL has none", () => {
    expect(resolvePageContext('/incidents/', null).currentList?.filters).toEqual([
      { field: 'tab', values: ['current'] },
    ]);
    expect(resolvePageContext('/customers/?tab=archived', null).currentList?.filters).toEqual([
      { field: 'tab', values: ['archived'] },
    ]);
  });

  it('sends no list from the Checks page, which is settings', () => {
    expect(resolvePageContext('/monitoring/checks/', null)).toEqual({
      currentPage: { kind: 'OTHER', title: 'Checks' },
    });
  });

  it('tells the two Monitoring tabs apart', () => {
    expect(resolvePageContext('/monitoring/', null)).toMatchObject({
      currentPage: { kind: 'LIST', title: 'Policies' },
      currentList: { module: 'POLICIES' },
    });
    expect(resolvePageContext('/monitoring/?tab=queries', null)).toMatchObject({
      currentPage: { kind: 'LIST', title: 'Queries' },
      currentList: { module: 'QUERIES', filters: [] },
    });
  });

  it('names the Configuration Profiles tab and pages only while profiles are on here', () => {
    const profilesPage = { currentPage: { kind: 'OTHER', title: 'Configuration Profiles' } };
    const flags = { windowsMdmProfiles: true };
    expect(resolvePageContext('/monitoring/?tab=profiles', null, flags)).toEqual(profilesPage);
    expect(resolvePageContext('/monitoring/profiles/new/', null, flags)).toMatchObject(profilesPage);
    expect(resolvePageContext('/monitoring/profiles/disk-encryption/', null, flags)).toMatchObject(profilesPage);

    const policies = { currentPage: { kind: 'LIST', title: 'Policies' }, currentList: { module: 'POLICIES' } };
    expect(resolvePageContext('/monitoring/?tab=profiles', null)).toMatchObject(policies);
    expect(resolvePageContext('/monitoring/profiles/details/?id=p-1', null)).toMatchObject(policies);
    expect(resolvePageContext('/monitoring/profiles/disk-encryption/', null)).toMatchObject(policies);
  });

  it('names the Audit log tab and an audit event page only while the audit log is on here', () => {
    const flags = { auditLog: true };
    expect(resolvePageContext('/logs-page/?tab=audit&auditTarget=SCRIPT&auditSearch=old', null, flags)).toEqual({
      currentPage: { kind: 'OTHER', title: 'Audit log' },
    });
    expect(resolvePageContext('/logs-page/audit-event/?id=ev-1', null, flags)).toEqual({
      currentPage: { kind: 'OTHER', title: 'Audit event' },
    });
    // The Logs tab stays the Logs list.
    expect(resolvePageContext('/logs-page/?toolTypes=FLEET', null, flags)).toMatchObject({
      currentPage: { kind: 'LIST', title: 'Logs' },
      currentList: { module: 'LOGS', filters: [{ field: 'toolTypes', values: ['FLEET'] }] },
    });

    // Off: the tab is Logs, and the event page is not found, under the Logs module.
    expect(resolvePageContext('/logs-page/?tab=audit', null)).toMatchObject({
      currentPage: { kind: 'LIST', title: 'Logs' },
      currentList: { module: 'LOGS' },
    });
    expect(resolvePageContext('/logs-page/audit-event/?id=ev-1', null).currentPage).toMatchObject({
      kind: 'OTHER',
      title: 'Logs',
    });
  });

  it("names an audit event's page after the event it read, only while the audit log is on here", () => {
    expect(resolvePageContext('/logs-page/audit-event/?id=ev-1', SCRIPT_RUN, { auditLog: true })).toEqual({
      currentPage: { kind: 'ENTITY', title: 'Audit event: Script run' },
    });
    // Another page's record still open while the event is read is not this page's.
    expect(resolvePageContext('/logs-page/audit-event/?id=ev-1', MACBOOK, { auditLog: true })).toEqual({
      currentPage: { kind: 'OTHER', title: 'Audit event' },
    });
    expect(resolvePageContext('/logs-page/audit-event/?id=ev-1', SCRIPT_RUN).currentPage.kind).toBe('OTHER');
  });

  it("names a list's archive as its section", () => {
    expect(resolvePageContext('/scripts/archived/', null)).toMatchObject({
      currentPage: { kind: 'LIST', title: 'Scripts', section: 'archive' },
      currentList: { module: 'SCRIPTS' },
    });
  });

  it('names the Vulnerabilities tab of Software as its section, the list by its own module', () => {
    expect(resolvePageContext('/software/vulnerabilities/', null)).toMatchObject({
      currentPage: { kind: 'LIST', title: 'Software', section: 'vulnerabilities' },
      currentList: { module: 'VULNERABILITIES' },
    });
  });

  it('names an entity page after its open entity, and by its module, never as an entity, without it', () => {
    expect(resolvePageContext('/devices/details/?id=m-1', MACBOOK)).toEqual({
      currentPage: { kind: 'ENTITY', title: 'Device: MacBook' },
    });
    // Before it lands, or once it is gone: the agent would promise a <current_view> that never comes.
    expect(resolvePageContext('/devices/details/?id=m-1', null).currentPage).toEqual({
      kind: 'OTHER',
      title: 'Devices',
    });
    expect(resolvePageContext('/incidents/details/?id=i-1', null).currentPage).toEqual({
      kind: 'OTHER',
      title: 'Incidents',
    });
    // An entity of another page still open: not this page's.
    expect(resolvePageContext('/customers/details/?id=o-1', MACBOOK).currentPage).toEqual({
      kind: 'OTHER',
      title: 'Customers',
    });
  });

  it('sends the Settings tab or sub-page as the section', () => {
    expect(resolvePageContext('/settings/?tab=api-keys', null).currentPage).toEqual({
      kind: 'SETTINGS',
      title: 'Settings',
      section: 'api-keys',
    });
    expect(resolvePageContext('/settings/sso/', null).currentPage).toEqual({
      kind: 'SETTINGS',
      title: 'Settings',
      section: 'sso',
    });
    expect(resolvePageContext('/settings/', null).currentPage).toEqual({ kind: 'SETTINGS', title: 'Settings' });
  });

  it("sends Mingo's settings pages as the Settings card's tabs they show, under their own names", () => {
    expect(resolvePageContext('/mingo/customization/', null).currentPage).toEqual({
      kind: 'SETTINGS',
      title: 'Mingo › Customization',
      section: 'mingo',
    });
    expect(resolvePageContext('/mingo/customization?tab=fae&edit=true', null).currentPage).toEqual({
      kind: 'SETTINGS',
      title: 'Mingo › Customization',
      section: 'customer',
    });
    expect(resolvePageContext('/mingo/settings', null).currentPage).toEqual({
      kind: 'SETTINGS',
      title: 'Mingo › Settings',
      section: 'guardrails',
    });
  });

  it('sends Settings › Device Guardrails as the tab it shows, under its own name', () => {
    expect(resolvePageContext('/settings/device-guardrails/?edit=true', null).currentPage).toEqual({
      kind: 'SETTINGS',
      title: 'Device Guardrails',
      section: 'device-guardrails',
    });
  });

  it('sends Memory context for general and customer Memory pages', () => {
    expect(resolvePageContext('/mingo/memory?tab=notes', null).currentPage).toEqual({
      kind: 'MEMORY',
      title: 'Mingo › Memory',
      section: 'notes',
    });
    expect(resolvePageContext('/customers/details?id=o-1&tab=memory', null).currentPage).toEqual({
      kind: 'MEMORY',
      title: 'Memory',
      section: 'customer',
    });
  });

  it("sends any other page as OTHER, under its module's name", () => {
    expect(resolvePageContext('/scripts/new/', null).currentPage).toEqual({
      kind: 'OTHER',
      title: 'Scripts',
      section: 'new',
    });
    expect(resolvePageContext('/checkout/success/', null).currentPage).toEqual({ kind: 'OTHER', title: 'Checkout' });
  });

  it("keeps within the ai-agent's limits, which would reject the whole message", () => {
    const long = 'x'.repeat(500);
    const many = Array.from({ length: 60 }, (_, i) => `osTypes=S${i}`).join('&');
    const fields = Array.from({ length: 30 }, (_, i) => `f${i}=v`).join('&');

    const { currentList } = resolvePageContext(`/devices/?search=${long}&tags=${long}&${many}&${fields}`, null);
    expect(currentList?.search).toHaveLength(PAGE_CONTEXT_LIMITS.search);
    expect(currentList?.filters).toHaveLength(PAGE_CONTEXT_LIMITS.filters);
    expect(currentList?.filters?.find(f => f.field === 'tags')?.values[0]).toHaveLength(PAGE_CONTEXT_LIMITS.value);
    expect(currentList?.filters?.find(f => f.field === 'osTypes')?.values).toHaveLength(PAGE_CONTEXT_LIMITS.values);

    const entity = resolvePageContext('/devices/details/?id=m-1', { ...MACBOOK, label: long }).currentPage;
    expect(entity.title).toHaveLength(PAGE_CONTEXT_LIMITS.title);
    expect(resolvePageContext(`/settings/?tab=${long}`, null).currentPage.section).toHaveLength(
      PAGE_CONTEXT_LIMITS.section,
    );
  });
});

describe('pageContextHref', () => {
  it('is the page on screen', () => {
    expect(pageContextHref({ pathname: '/devices/', search: '?statuses=OFFLINE' }, '/tickets/')).toBe(
      '/devices/?statuses=OFFLINE',
    );
  });

  it("is the page a chat page was opened from, and Mingo's home without one", () => {
    expect(pageContextHref({ pathname: '/mingo/chat/', search: '?id=d-1' }, '/devices/?statuses=OFFLINE')).toBe(
      '/devices/?statuses=OFFLINE',
    );
    expect(pageContextHref({ pathname: '/mingo/chat/', search: '?id=d-1' }, null)).toBe('/mingo');
    // A desktop's home is a new chat with no page, wherever the tab was before it.
    expect(pageContextHref({ pathname: '/mingo/', search: '' }, '/devices/')).toBe('/mingo/');
    expect(pageContextHref({ pathname: '/mingo/chat/', search: '?id=d-1' }, '/mingo/')).toBe('/mingo/');
  });

  it('on a phone, is the page a new chat was started over, for the home and a chat started there', () => {
    const phone = { newChatPage: '/devices/?statuses=OFFLINE' };
    expect(pageContextHref({ pathname: '/mingo/', search: '' }, '/devices/', phone)).toBe('/devices/?statuses=OFFLINE');
    expect(pageContextHref({ pathname: '/mingo/chat/', search: '?id=d-1' }, '/mingo/', phone)).toBe(
      '/devices/?statuses=OFFLINE',
    );
    // A chat opened from a page keeps that page.
    expect(pageContextHref({ pathname: '/mingo/chat/', search: '?id=d-1' }, '/tickets/', phone)).toBe('/tickets/');
    // Pages are about themselves.
    expect(pageContextHref({ pathname: '/logs-page/', search: '' }, null, phone)).toBe('/logs-page/');
  });

  it('on a phone, is no page for a home reached without starting a new chat over one', () => {
    const phone = { newChatPage: null };
    expect(pageContextHref({ pathname: '/mingo/', search: '' }, null, phone)).toBe('/mingo');
    // The tab was on a page before: the home does not pick it up, nor does a chat started there.
    expect(pageContextHref({ pathname: '/mingo/', search: '' }, '/settings/', phone)).toBe('/mingo');
    expect(pageContextHref({ pathname: '/mingo/chat/', search: '?id=d-1' }, '/mingo/', phone)).toBe('/mingo/');
  });

  it("tells Mingo's home from a page", () => {
    expect(isMingoHomeHref('/mingo/')).toBe(true);
    expect(isMingoHomeHref('/mingo')).toBe(true);
    expect(isMingoHomeHref('/mingo/chat/?id=d-1')).toBe(false);
    expect(isMingoHomeHref('/devices/?statuses=OFFLINE')).toBe(false);
  });
});

describe('viewPageOf', () => {
  it('names a detail page by its path and id, whatever its tab, filters or trailing slash', () => {
    expect(viewPageOf('/devices/details/?id=m-1&tab=software&swPage=2')).toEqual({
      path: '/devices/details',
      id: 'm-1',
    });
    expect(viewPageOf('/devices/details?id=m-1')).toEqual({ path: '/devices/details', id: 'm-1' });
    expect(viewPageOf('/devices/')).toEqual({ path: '/devices', id: null });
  });
});

describe('openerView', () => {
  const INCIDENT = {
    type: 'INSIGHT' as const,
    id: 'ins-1',
    label: 'Disk full',
    page: { path: '/incidents/details', id: 'i-1' },
  };
  const OTHER_INCIDENT = {
    ...INCIDENT,
    id: 'ins-2',
    label: 'CPU high',
    page: { path: '/incidents/details', id: 'i-2' },
  };

  it("finds the record an entity page set, among Mingo's context, by the page it was set on", () => {
    expect(openerView('/incidents/details/?id=i-1', [OTHER_INCIDENT, INCIDENT])).toBe(INCIDENT);
    expect(openerView('/incidents/details/?id=i-1&tab=timeline', [INCIDENT])).toBe(INCIDENT);
  });

  it('finds none for another page, a record taken out of the context, or a page that is no entity page', () => {
    expect(openerView('/incidents/details/?id=i-3', [INCIDENT])).toBeNull();
    expect(openerView('/incidents/details/?id=i-1', [])).toBeNull();
    expect(openerView('/incidents/', [INCIDENT])).toBeNull();
    // A record of another kind on the same path is not this page's.
    expect(openerView('/incidents/details/?id=i-1', [{ ...INCIDENT, type: 'DEVICE' }])).toBeNull();
    // A record kept before views carried their page (no `page`): not matched.
    expect(openerView('/incidents/details/?id=i-1', [{ type: 'INSIGHT', id: 'ins-1', label: 'Disk full' }])).toBeNull();
  });
});

describe('messagePageContext', () => {
  const INCIDENT = {
    type: 'INSIGHT' as const,
    id: 'ins-1',
    label: 'Disk full',
    page: { path: '/incidents/details', id: 'i-1' },
  };
  const onChat = (dialogId: string | null, overrides: Partial<Parameters<typeof messagePageContext>[0]> = {}) =>
    messagePageContext({
      location: { pathname: '/mingo/chat/', search: dialogId ? `?id=${dialogId}` : '' },
      lastPage: '/incidents/details/?id=i-1',
      openView: null,
      recentViews: [INCIDENT],
      dialogId,
      openerDialogId: 'd-1',
      ...overrides,
    });

  it('sends, on the chat page, the record of the page it was opened from, for the chat it was opened with', () => {
    expect(onChat('d-1')).toEqual({
      currentPage: { kind: 'ENTITY', title: 'Incident: Disk full' },
      href: '/incidents/details/?id=i-1',
      view: INCIDENT,
    });
  });

  it('sends no record and no ENTITY for another chat opened there, or once the record left the context', () => {
    for (const context of [onChat('d-2'), onChat('d-1', { recentViews: [] }), onChat(null)]) {
      expect(context.view).toBeNull();
      expect(context.currentPage).toEqual({ kind: 'OTHER', title: 'Incidents' });
    }
  });

  it('sends the open view on a page on screen, under the sheet', () => {
    const device = {
      type: 'DEVICE' as const,
      id: 'm-1',
      label: 'MacBook',
      page: { path: '/devices/details', id: 'm-1' },
    };
    expect(
      messagePageContext({
        location: { pathname: '/devices/details/', search: '?id=m-1&tab=hardware' },
        lastPage: '/devices/details/?id=m-1&tab=hardware',
        openView: device,
        recentViews: [INCIDENT],
        dialogId: 'd-9',
        openerDialogId: null,
      }),
    ).toMatchObject({ currentPage: { kind: 'ENTITY', title: 'Device: MacBook' }, view: device });
  });

  it("sends on a phone's home the record of the page its new chat was started over", () => {
    expect(
      messagePageContext({
        location: { pathname: '/mingo/', search: '' },
        lastPage: '/mingo/',
        phone: { newChatPage: '/incidents/details/?id=i-1' },
        openView: null,
        recentViews: [INCIDENT],
        dialogId: null,
        openerDialogId: null,
      }),
    ).toMatchObject({ currentPage: { kind: 'ENTITY', title: 'Incident: Disk full' }, view: INCIDENT });
  });
});
