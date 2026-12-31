import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { routes } from '@/lib/routes';
import { isLinkedParam, LINKED_PAGE_PREFIXES, LINKED_PAGES, linkedRoute } from './linked-pages';

/** The pages no link opens: they start something as they open, or are a form to fill in. */
const NOT_LINKED = [
  // Connect to a device, or to a session on it, by themselves.
  '/devices/details/file-manager',
  '/devices/details/live-session',
  '/devices/details/remote-desktop',
  '/devices/details/remote-shell',
  // Steps of a flow that has its own way in.
  '/checkout/cancel',
  '/checkout/success',
  '/onboarding',
  '/setup',
  // Forms.
  '/cloud-tenant-management/delete',
  '/cloud-tenant-management/disconnect',
  '/cloud-tenant-management/edit',
  '/cloud-tenant-management/new',
  '/cloud-tenant-management/reconnect',
  '/customers/edit',
  '/customers/new',
  '/devices/new',
  '/knowledge-base/edit',
  '/knowledge-base/new',
  '/monitoring/policy/edit',
  '/monitoring/policy/new',
  '/monitoring/profiles/edit',
  '/monitoring/profiles/new',
  '/monitoring/query/edit',
  '/monitoring/query/new',
  '/scripts/details/run',
  '/scripts/edit',
  '/scripts/new',
  '/scripts/schedules/devices',
  '/scripts/schedules/edit',
  '/scripts/schedules/new',
  '/settings/email-to-ticket/edit',
  '/settings/email-to-ticket/new',
  '/software/adopt',
  '/software/auto-update',
  '/software/install',
  '/software/os/policy',
  '/software/os/policy/new',
  '/software/update',
  '/tickets/new',
  '/users/edit',
  '/users/link',
];

/** Every page of the signed-in app, by its address. */
function appPages(): string[] {
  const root = join(__dirname, '../../app/(app)');
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter(file => /(^|[\\/])page\.tsx$/.test(file))
    .map(file => `/${file.replace(/\\/g, '/').replace(/\/?page\.tsx$/, '')}`);
}

describe('the pages a link may open', () => {
  // A new page: does it only show something? Then LINKED_PAGES. Does it start something, or is it a form? NOT_LINKED.
  it('sorts every page of the app into one list', () => {
    const inPath = (page: string) => LINKED_PAGE_PREFIXES.some(prefix => page.startsWith(`${prefix}[`));
    expect(
      appPages()
        .filter(page => !inPath(page))
        .sort(),
    ).toEqual([...LINKED_PAGES, ...NOT_LINKED].sort());
  });

  it.each(NOT_LINKED)('never opens %s', page => {
    expect(linkedRoute(`${page}?id=1`)).toBeNull();
  });

  it.each([
    '/auth',
    '/auth/login',
    '/install?token=x',
    '/nowhere',
    '/incidents/details/more',
    '/help-center/legal/',
    '/auth/signup',
  ])('never opens %s', page => {
    expect(linkedRoute(page)).toBeNull();
  });
});

describe('the route of a link', () => {
  it.each([
    routes.incidents.details('SW5zaWdodDox=='),
    routes.devices.remoteSessionRecording('rec-1'),
    routes.customers.details('c-1', { tab: 'tickets' }),
    routes.mingo.chat('d-1'),
    routes.incidents.filtered({ severity: ['HIGH'], tab: 'current' }),
    routes.helpCenter.knowledgeBaseDoc('getting-started/first-steps.md'),
    routes.helpCenter.legal('privacy'),
    routes.settings.root(),
  ])('is the page itself: %s', route => {
    const opened = new URL(linkedRoute(route) ?? '', 'https://x');
    const asked = new URL(route, 'https://x');
    expect(opened.pathname).toBe(asked.pathname);
    expect([...opened.searchParams]).toEqual([...asked.searchParams]);
  });

  it('leaves out what would open a form, or print words of the link', () => {
    expect(linkedRoute('/devices/details?id=d-1&action=runScript&tab=os')).toBe('/devices/details?id=d-1&tab=os');
    expect(linkedRoute('/mingo/settings?edit=true')).toBe('/mingo/settings');
    expect(linkedRoute('/notifications?entityId=1&entityName=Call%20us')).toBe('/notifications?entityId=1');
    expect(linkedRoute('/dashboard?mingoDialog=d-1')).toBe('/dashboard');
  });

  it('keeps how a list is narrowed, also under the name of a list of its own', () => {
    for (const page of [
      '/devices/details?id=d-1&tab=logs&logSearch=disk&logLevels=error&cveSeverity=HIGH',
      '/settings/email-to-ticket/held?reason=SPAM',
      '/tickets?type=INCIDENT&unread=true',
      '/customers/details?id=c-1&tab=devices&devicesOsTypes=MAC',
    ])
      expect([...new URL(linkedRoute(page) ?? '', 'https://x').searchParams]).toEqual([
        ...new URL(page, 'https://x').searchParams,
      ]);
  });

  // A new one: does it only narrow a list? Then LINKED_PARAMS. Does it open or do something? Here.
  it('sorts every filter the pages declare', () => {
    const root = join(__dirname, '../../app');
    const declared = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter(file => /\.tsx?$/.test(file) && !file.includes('.test.'))
      .flatMap(file => [
        ...readFileSync(join(root, file), 'utf8').matchAll(
          /(?:[{,]|^)\s*(\w+): \{ type: '(?:string|array|number|boolean)'/gm,
        ),
      ])
      .map(([, name = '']) => name);
    expect(declared).toContain('search');
    expect([...new Set(declared)].filter(name => !isLinkedParam(name)).sort()).toEqual([
      'action',
      'entityName',
      'refresh',
    ]);
  });

  it('opens a page at the address it had before it moved', () => {
    expect(linkedRoute('/devices/archive?organizationId=o-1')).toBe('/devices/trash?organizationId=o-1');
    // One that became a form is not opened.
    expect(linkedRoute('/scripts/create')).toBeNull();
  });
});
