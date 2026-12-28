import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { historyOf, noHistory } from '@/lib/history-entries.fixtures';
import { routes } from '@/lib/routes';
import { type CustomerOrigin, customerBehind, useCustomerOrigin } from './customer-origin';

const BASE = 'https://tenant.example/';
const DEVICE = routes.devices.details('1');

/** The customer behind the last of these pages. */
function behind(record: string, ...paths: string[]): string | null {
  const entries = paths.map(path => ({ url: new URL(path, BASE).href }));
  return customerBehind(record, entries, entries.length - 1, BASE);
}

/** Which customer's page a record was opened over (CU-17tkuw6gty9). */
describe('customerBehind', () => {
  it.each([
    ["the customer's page", '/customers/details/?id=org-1&devicesSearch=hp'],
    ["the customer's Trash", '/devices/trash/?organizationId=org-1'],
    ["the customer's group", '/customers/group/?id=g-1&customerId=org-1'],
    ["the customer's possible duplicates", '/customers/duplicates/?id=org-1'],
  ])('%s', (_name, page) => {
    expect(behind(DEVICE, page, '/devices/details/?id=1')).toBe('org-1');
  });

  // The links the app writes, so a builder that stops writing the customer's param fails here (CU-17tkuw6h6dc).
  it.each([
    ["the customer's page", routes.customers.details('org-1', { tab: 'devices' })],
    ["the customer's Trash", routes.devices.trash({ organizationId: 'org-1' })],
    ["the customer's group", routes.customers.group('g-1', { customerId: 'org-1' })],
    ["the customer's possible duplicates", routes.customers.duplicates('org-1')],
  ])('%s, as routes.ts links it', (_name, page) => {
    expect(behind(DEVICE, page, DEVICE)).toBe('org-1');
  });

  it.each([
    ['the Devices list', '/devices/?search=hp'],
    ['the whole Trash', '/devices/trash/'],
    ['a group opened on its own', '/customers/group/?id=g-1'],
    ['the customers list', '/customers/'],
    ['a ticket', '/tickets/dialog/?id=7'],
    ['another device', '/devices/details/?id=2'],
  ])('%s is no customer page, whatever is behind it', (_name, page) => {
    expect(behind(DEVICE, '/customers/details/?id=org-1', page, '/devices/details/?id=1')).toBeNull();
  });

  it('a direct link has nothing behind', () => {
    expect(behind(DEVICE, '/devices/details/?id=1')).toBeNull();
  });

  it("reads past the record's own entries: its tabs and its sub-pages", () => {
    expect(
      behind(
        DEVICE,
        '/customers/details/?id=org-1',
        '/devices/details/?id=1',
        '/devices/details/file-manager/?id=1',
        '/devices/details/?id=1&tab=logs',
        '/devices/details/remote-shell/?id=1',
      ),
    ).toBe('org-1');
  });

  it("does not take another device's sub-page, or a recording, for its own", () => {
    for (const page of ['/devices/details/file-manager/?id=2', '/devices/details/remote-session/?id=rec-1']) {
      expect(behind(DEVICE, '/customers/details/?id=org-1', page, '/devices/details/?id=1')).toBeNull();
    }
  });

  it('starts at the current entry: while the record first renders, that is still the page it was opened over', () => {
    expect(behind(DEVICE, '/devices/', '/customers/details/?id=org-1')).toBe('org-1');
    expect(behind(DEVICE, '/customers/details/?id=org-1', '/devices/')).toBeNull();
  });

  it('stops at an entry it cannot read', () => {
    const own = { url: new URL(DEVICE, BASE).href };
    expect(customerBehind(DEVICE, [{ url: null }, own], 1, BASE)).toBeNull();
    const elsewhere = { url: 'https://elsewhere.example/customers/details/?id=org-1' };
    expect(customerBehind(DEVICE, [elsewhere, own], 1, BASE)).toBeNull();
  });
});

describe('useCustomerOrigin', () => {
  let root: Root;
  let seen: CustomerOrigin | null;

  function Probe({ href }: { href: string }) {
    seen = useCustomerOrigin(href);
    return null;
  }

  const render = (href: string) => act(() => root.render(<Probe href={href} />));

  beforeEach(() => {
    root = createRoot(document.createElement('div'));
  });

  afterEach(() => {
    act(() => root.unmount());
    noHistory();
  });

  it('keeps what it read as the record opened, whatever is added to the history later', () => {
    historyOf('/customers/details/?id=org-1');
    render(DEVICE);
    expect(seen).toEqual({ customerId: 'org-1' });
    historyOf('/customers/details/?id=org-1', '/devices/details/?id=1', '/devices/');
    render(DEVICE);
    expect(seen).toEqual({ customerId: 'org-1' });
  });

  it('reads again for another record on the same page', () => {
    historyOf('/customers/details/?id=org-1', '/devices/details/?id=1');
    render(DEVICE);
    historyOf('/customers/details/?id=org-1', '/devices/details/?id=1', '/devices/details/?id=2');
    render(routes.devices.details('2'));
    expect(seen).toEqual({ customerId: null });
  });

  it('cannot tell where the browser does not list its history', () => {
    render(DEVICE);
    expect(seen).toBeNull();
  });
});
