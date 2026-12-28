/**
 * The Customer and Device lists of the ticket form: each list is one page, so the ticket's own customer and device, and
 * a pick a later search moved off the page, stay in it with their names; a new customer drops the old device pick.
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ticket } from '../../types/ticket.types';
import { useCustomerDeviceOptions } from './use-customer-device-options';

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useDebounce: (value: string) => value,
}));
const page = (options: { value: string; label: string }[]) => (search: string) =>
  options.filter(({ label }) => label.toLowerCase().includes(search.toLowerCase()));
const customersPage = page([
  { value: 'org-nw', label: 'Northwind' },
  { value: 'org-ct', label: 'Contoso' },
]);
const devicesPage = page([
  { value: 'm-1', label: 'NW-LT-0455' },
  { value: 'm-2', label: 'NW-PC-0112' },
]);
vi.mock('../../hooks/use-ticket-options', () => ({
  useOrganizationOptions: (search: string) => ({ options: customersPage(search), isLoading: false }),
  useDeviceOptions: (_organizationId: string | undefined, search: string) => ({
    options: devicesPage(search),
    isLoading: false,
  }),
}));

let lists: ReturnType<typeof useCustomerDeviceOptions>;
function Lists({ ticket }: { ticket?: Ticket }) {
  const current = useCustomerDeviceOptions({ organizationId: 'org-nw', ticket, prefill: undefined });
  useEffect(() => {
    lists = current;
  });
  return null;
}
const labels = (list: 'customers' | 'devices') => lists[list].options.map(({ label }) => label);

let root: Root;
beforeEach(() => {
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

describe('useCustomerDeviceOptions', () => {
  it("keeps the ticket's own customer and device in lists that do not have them", () => {
    const ticket = {
      organizationId: 'org-far',
      organizationName: 'Fabrikam',
      deviceId: 'm-far',
      deviceHostname: 'FB-LT-0001',
    } as unknown as Ticket;
    act(() => root.render(<Lists ticket={ticket} />));

    expect(labels('customers')).toEqual(['Fabrikam', 'Northwind', 'Contoso']);
    expect(lists.devices.options[0]?.value).toBe('m-far');
  });

  it('keeps a pick that a search moved off the page', () => {
    act(() => root.render(<Lists />));
    act(() => lists.devices.pin({ value: 'm-1', label: 'NW-LT-0455' }));
    act(() => lists.devices.onSearch('PC'));

    expect(labels('devices')).toEqual(['NW-LT-0455', 'NW-PC-0112']);
  });

  it('drops the picked device and its search with a new customer', () => {
    act(() => root.render(<Lists />));
    act(() => lists.devices.pin({ value: 'm-9', label: 'OLD-PICK' }));
    act(() => lists.devices.onSearch('PC'));
    act(() => lists.customers.pin({ value: 'org-ct', label: 'Contoso' }));

    expect(labels('devices')).toEqual(['NW-LT-0455', 'NW-PC-0112']);
  });
});
