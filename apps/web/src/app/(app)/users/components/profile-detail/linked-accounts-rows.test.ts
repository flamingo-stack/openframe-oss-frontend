/** The Linked Accounts rows (Figma "IAM 20261225", 3.2, 3.9, 7.2): linked accounts, then connected directories with none. */
import { describe, expect, it, vi } from 'vitest';
import { asInstant } from '@/lib/graphql-scalars';

// The rows ask the unlink decision which link it takes; the operations beside it are not read here.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
}));

import { linkedAccountRows, type LinkedAccountRowsInput, nothingToLink } from './linked-accounts-rows';

type Link = LinkedAccountRowsInput['linkedAccounts'][number];
type Connection = LinkedAccountRowsInput['connections'][number];

const M365: Connection = { id: 'c-1', name: 'Northwind Entra', provider: 'MICROSOFT_365' };
const GOOGLE: Connection = { id: 'c-2', name: 'Northwind Google', provider: 'GOOGLE_WORKSPACE' };

const link = (overrides: Partial<Link> = {}): Link => ({
  id: 'l-1',
  system: 'MICROSOFT_365',
  connection: { id: 'c-1', name: 'Northwind Entra' },
  externalKey: 'key-1',
  signInName: 'p.raman@northwind.example',
  matchedBy: 'AUTO',
  linkedAt: asInstant('2026-09-02T09:41:00Z'),
  state: 'ACTIVE',
  ...overrides,
});

const rows = (overrides: Partial<LinkedAccountRowsInput> = {}) =>
  linkedAccountRows({
    notAPerson: false,
    linkedAccounts: [link()],
    directoryAccounts: [{ sourceId: 'key-1', status: 'ACTIVE' }],
    connections: [M365, GOOGLE],
    ...overrides,
  });

describe('linkedAccountRows', () => {
  it('draws the linked account, then the connected directory with none', () => {
    const [linked, missing, ...rest] = rows();
    expect(linked).toMatchObject({
      directory: 'Microsoft 365',
      signsInAs: 'p.raman@northwind.example',
      howLinked: 'Auto',
      status: 'Active',
      action: { kind: 'unlink', target: { linkedAccountId: 'l-1', system: 'MICROSOFT_365', live: true } },
    });
    expect(missing).toMatchObject({
      directory: 'Google Workspace',
      signsInAs: 'No account linked',
      howLinked: '—',
      status: null,
      linkedOn: '—',
      action: { kind: 'link' },
    });
    expect(rest).toEqual([]);
  });

  it('keeps the row of an account gone from its directory, whose unlink goes to no list', () => {
    const [gone] = rows({ linkedAccounts: [link({ state: 'GONE' })], directoryAccounts: [], connections: [M365] });
    expect(gone).toMatchObject({ status: 'Deprovisioned', action: { kind: 'unlink', target: { live: false } } });
    const [deleted] = rows({
      linkedAccounts: [link({ state: 'BLOCKED_IN_SYSTEM' })],
      directoryAccounts: [{ sourceId: 'key-1', status: 'DEPROVISIONED' }],
    });
    expect(deleted).toMatchObject({ status: 'Deprovisioned', action: { target: { live: false } } });
  });

  it('reads an unlinked account as no row: its directory is not linked', () => {
    const answer = rows({ linkedAccounts: [link({ state: 'UNLINKED' })], connections: [M365] });
    expect(answer).toHaveLength(1);
    expect(answer[0]).toMatchObject({ id: 'c-1', status: null });
  });

  it('takes a link with no connection for the directory of its system', () => {
    expect(rows({ linkedAccounts: [link({ connection: null })], connections: [M365] })).toHaveLength(1);
  });

  it("tells two directories of one provider by their connection's name", () => {
    const second: Connection = { id: 'c-3', name: 'Acme Entra', provider: 'MICROSOFT_365' };
    expect(rows({ connections: [M365, second] }).map(row => row.directory)).toEqual([
      'Microsoft 365 · Northwind Entra',
      'Microsoft 365 · Acme Entra',
    ]);
  });

  it('offers nothing on a person marked not a person', () => {
    expect(rows({ notAPerson: true }).map(row => row.action)).toEqual([null, null]);
  });
});

describe('nothingToLink', () => {
  it('names the customers', () => {
    expect(nothingToLink([{ name: 'Northwind Logistics' }])).toBe(
      'Nothing to link: Northwind Logistics has no Microsoft 365 or Google Workspace connected.',
    );
    expect(nothingToLink([{ name: 'Northwind Logistics' }, { name: 'Acme' }])).toBe(
      'Nothing to link: Northwind Logistics and Acme have no Microsoft 365 or Google Workspace connected.',
    );
  });
});
