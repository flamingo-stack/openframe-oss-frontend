/**
 * Routes that moved or were removed outright, read by the not-found page and by the links that open a page
 * (`app-links/linked-pages.ts`): a link in an old email outlives a rename. The `/edit/new` entries catch
 * pre-migration path-param create links directly: without them those would match the not-found page's `{id}`
 * patterns with id='new' and depend on the edit pages' `?id=new` compat redirect.
 */
export const RENAMED_ROUTES: Record<string, string> = {
  // Second step of the old two-step signup. Signup is one screen now and the route is gone; a
  // direct visit already bounced to /auth back when it existed, since it needed org details a
  // previous screen had put in sessionStorage.
  '/auth/signup': '/auth',
  '/scripts/create': '/scripts/new',
  '/scripts/schedules/create': '/scripts/schedules/new',
  '/customers/edit/new': '/customers/new',
  '/monitoring/policy/edit/new': '/monitoring/policy/new',
  '/monitoring/query/edit/new': '/monitoring/query/new',
  // Cloud Tenant Management left Settings for a module of its own (sidebar
  // "Integrations"). The `?id=` query rides along unchanged.
  '/settings/tenant-management': '/cloud-tenant-management',
  '/settings/tenant-management/new': '/cloud-tenant-management/new',
  '/settings/tenant-management/details': '/cloud-tenant-management/details',
  '/settings/tenant-management/edit': '/cloud-tenant-management/edit',
  '/settings/tenant-management/reconnect': '/cloud-tenant-management/reconnect',
  // The devices archive became the Trash. The `?organizationId=` query rides along unchanged.
  '/devices/archive': '/devices/trash',
};
