import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { routes } from '@/lib/routes';
import { linkedRoute } from './linked-route';

/** Every page of the signed-in app, by its address. */
function appPages(): string[] {
  const root = join(__dirname, '../../app/(app)');
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter(file => /(^|[\\/])page\.tsx$/.test(file))
    .map(file => `/${file.replace(/\\/g, '/').replace(/\/?page\.tsx$/, '')}`)
    .map(page => page.replace(/\[.*$/, 'one'));
}

describe('the pages a link opens', () => {
  it('are all of the app, but the ones that connect to a device and the flows with their own way in', () => {
    expect(
      appPages()
        .filter(page => linkedRoute(page) === null)
        .sort(),
    ).toEqual([
      '/checkout/cancel',
      '/checkout/success',
      '/devices/details/file-manager',
      '/devices/details/live-session',
      '/devices/details/remote-desktop',
      '/devices/details/remote-shell',
      '/onboarding',
      '/setup',
    ]);
  });

  it.each([
    routes.incidents.details('SW5zaWdodDox=='),
    routes.devices.remoteSessionRecording('rec-1'),
    routes.customers.details('c-1', { tab: 'tickets' }),
    routes.mingo.chat('d-1'),
    routes.incidents.filtered({ severity: ['HIGH', 'CRITICAL'], tab: 'current' }),
    routes.helpCenter.knowledgeBaseDoc('getting-started/first-steps.md'),
    routes.helpCenter.legal('privacy'),
    routes.tickets.new({ title: 'Printer' }),
    routes.settings.root(),
  ])('open as the registry writes them: %s', route => {
    expect(linkedRoute(route)).toBe(route);
  });

  it.each([
    routes.devices.remoteShell('d-1'),
    routes.devices.liveSession('s-1'),
    routes.auth.login,
    routes.install,
    routes.root,
    '/nowhere',
    '/incidents/details/more',
    '/help-center/legal/',
    '/',
  ])('never %s', page => {
    expect(linkedRoute(page)).toBeNull();
  });
});
