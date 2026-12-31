/**
 * Which pages an open link may open: every page of the route registry (`lib/routes.ts`), so a page added there has a
 * link with nothing to add here.
 */
import { routes } from '@/lib/routes';

/** Outside the signed-in app, or a step of a flow with its own way in. */
const OUTSIDE = new Set<keyof typeof routes>([
  'root',
  'auth',
  'install',
  'accountDeleted',
  'accountDeletion',
  'checkout',
  'onboarding',
  'setup',
]);

/** These connect to a device as they open. A person presses that button, never a link: any website can write one. */
const CONNECTS = [
  routes.devices.remoteShell,
  routes.devices.remoteDesktop,
  routes.devices.fileManager,
  routes.devices.liveSession,
].map(pathOf);

/** A route as the registry holds it: an address, or a builder of one. */
type Route = string | ((...values: never[]) => string);
type Registered = Route | { readonly [name: string]: Registered };

/** A route's path. A builder is asked with nothing filled in, so one that ends in `/` is a tree of pages. */
function pathOf(route: Route): string {
  const nothing = '' as never;
  const address = typeof route === 'string' ? route : route(nothing, nothing);
  return address.split('?')[0] ?? '';
}

function pathsOf(registered: Registered): string[] {
  if (typeof registered === 'string' || typeof registered === 'function') return [pathOf(registered)];
  return Object.values(registered).flatMap(pathsOf);
}

const PATHS = (Object.keys(routes) as (keyof typeof routes)[])
  .filter(name => !OUTSIDE.has(name))
  .flatMap(name => pathsOf(routes[name]))
  .filter(path => !CONNECTS.includes(path));

/** The route a link's address opens, or null for an address no link opens. */
export function linkedRoute(address: string): string | null {
  const path = pathOf(address);
  const opens = PATHS.some(known => (known.endsWith('/') ? path.startsWith(known) && path !== known : path === known));
  return opens ? address : null;
}
