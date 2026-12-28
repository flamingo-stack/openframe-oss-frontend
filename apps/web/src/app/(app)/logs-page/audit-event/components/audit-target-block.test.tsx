/**
 * The event page's Customer and Device rows: a link while the customer or device exists; once it is deleted, its name
 * at the time of the event (oss-lib #3358), else its stored id, and "Deleted", with no link (CU-17tkuw6edp6).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  auditTargetBlock_event$data,
  auditTargetBlock_event$key,
} from '@/__generated__/auditTargetBlock_event.graphql';
import { routes } from '@/lib/routes';

// The `graphql` tag needs the Relay transform, which vitest has no equivalent of; a fragment read hands back the
// record it was given.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useFragment: (_fragment: unknown, ref: unknown) => ref,
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
}));

import { AuditTargetBlock } from './audit-target-block';

type TargetFields = Omit<auditTargetBlock_event$data, ' $fragmentType'>;

const event = (fields: Partial<TargetFields> = {}): auditTargetBlock_event$key =>
  ({
    eventId: 'ev-1',
    correlationId: null,
    targetType: 'TICKET',
    targetTypeLabel: 'Ticket',
    targetId: 'tkt-9',
    targetName: 'Printer offline',
    organizationId: 'org-1',
    organizationName: 'Acme Freight',
    organization: { organizationId: 'org-1', name: 'Acme Logistics' },
    deviceId: 'm-1',
    deviceName: 'NW-LT-0455',
    device: { machineId: 'm-1', displayName: 'Reception PC', hostname: 'rcp-01' },
    originTool: null,
    userAgent: null,
    ...fields,
  }) as unknown as auditTargetBlock_event$key;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (ref: auditTargetBlock_event$key) => act(() => root.render(<AuditTargetBlock eventRef={ref} />));

/** The links on the block: their text and where they lead. */
const links = () => [...container.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href')]);

describe('AuditTargetBlock', () => {
  it('links a customer and a device that exist, by their names now', () => {
    render(event());
    expect(links()).toEqual([
      ['Acme Logistics', routes.customers.details('org-1')],
      ['Reception PC', routes.devices.details('m-1')],
    ]);
    expect(container.textContent).not.toContain('Deleted');
  });

  it('names a deleted customer and device by their names at the time of the event, with no link', () => {
    render(event({ organization: null, device: null }));
    expect(links()).toEqual([]);
    const text = container.textContent ?? '';
    expect(text).toContain('Acme Freight');
    expect(text).toContain('NW-LT-0455');
    expect(text.match(/Deleted/g)).toHaveLength(2);
    expect(text).not.toContain('org-1');
    expect(text).not.toContain('m-1');
  });

  it('falls back to the stored id of a deleted one with no stored name', () => {
    render(event({ organization: null, organizationName: null, device: null, deviceName: ' ' }));
    const text = container.textContent ?? '';
    expect(text).toContain('org-1');
    expect(text).toContain('m-1');
    expect(text.match(/Deleted/g)).toHaveLength(2);
  });

  it('marks nothing deleted when the event names no customer and no device', () => {
    render(
      event({
        organizationId: null,
        organizationName: null,
        organization: null,
        deviceId: null,
        deviceName: null,
        device: null,
      }),
    );
    expect(links()).toEqual([]);
    expect(container.textContent).not.toContain('Deleted');
  });
});
