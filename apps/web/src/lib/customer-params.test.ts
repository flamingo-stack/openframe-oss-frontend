// The customers a page's address names that are not the person's (RBAC customer scope, CU-17tkuw6b742): every param the
// app writes a customer into is checked, whichever form the id is in.

import { describe, expect, it } from 'vitest';
import { NO_CUSTOMER, outsideCustomersOf } from './customer-params';
import { toGlobalId } from './relay-id';
import { routes } from './routes';

const OWN = new Set(['own-1', 'own-2']);

function check(address: string) {
  const [pathname, search = ''] = address.split('?');
  return outsideCustomersOf(pathname, new URLSearchParams(search), OWN);
}

describe('outsideCustomersOf', () => {
  it.each([
    ['no customer in the address', '/tickets?view=list'],
    ['their own customers', '/devices?organizationIds=own-1&organizationIds=own-2'],
    ['their own, as a global id', `/tickets?customer=${toGlobalId('Organization', 'own-1')}`],
    ['an empty param', '/tickets?customer='],
    ["the audit log's events of no customer", `/logs?tab=audit&auditCustomer=${NO_CUSTOMER}`],
    ['their own customer, in a list with a prefix', '/logs?tab=access&accessCustomer=own-1'],
    ['a param that only sounds alike', '/users?noncustomer=other&customerName=other'],
  ])('lets through %s', (_name, address) => {
    expect(check(address)).toBeNull();
  });

  it.each([
    ['customer', '/tickets?customer=other'],
    ['customers', '/settings/audit?customers=other'],
    ['organizationIds', '/devices?organizationIds=other'],
    ["a customer's Trash", '/devices/trash?organizationId=other'],
    ["Configuration Profiles' prefix", '/devices?profilesCustomers=other'],
    ["the audit log's prefix", '/logs?auditCustomer=other'],
    ["Access changes' prefix", '/logs?accessCustomer=other'],
    ["a schedule's Devices tab prefix", '/scripts/schedules/details?deviceOrganizationIds=other'],
  ])('a filter left with no customer, in %s: it would mean every customer', (_param, address) => {
    expect(check(address)).toEqual({ ids: ['other'], search: '', emptiesFilter: true });
  });

  it('keeps their own customers and every other param, and drops the pager of the wider list', () => {
    expect(check('/tickets?view=list&customer=own-1&customer=other&cursor=abc&search=vpn')).toEqual({
      ids: ['other'],
      search: 'view=list&search=vpn&customer=own-1',
      emptiesFilter: false,
    });
  });

  it('drops the pager of the list the customer was in, and leaves the one beside it on its page', () => {
    const address =
      '/logs?tab=audit&auditCustomer=own-1&auditCustomer=other&auditCursor=abc&auditPage=3&accessCursor=def';
    expect(check(address)).toEqual({
      ids: ['other'],
      search: 'tab=audit&accessCursor=def&auditCustomer=own-1',
      emptiesFilter: false,
    });
  });

  it('names an id once, as it stands in the address', () => {
    const id = toGlobalId('Organization', 'other');
    expect(check(`/devices?organizationIds=${id}&organizationIds=${id}`)?.ids).toEqual([id]);
  });

  it('a pre-filled form opens as if the link named nobody: without the customer, its name and its device', () => {
    const address = routes.tickets.new({
      title: 'VPN',
      organizationId: 'other',
      organizationName: 'Other',
      deviceId: 'd1',
      deviceName: 'PC-1',
    });
    expect(check(address)).toEqual({ ids: ['other'], search: 'title=VPN', emptiesFilter: false });
    expect(check(`${routes.devices.new()}?organizationId=other`)).toMatchObject({ search: '', emptiesFilter: false });
  });
});
