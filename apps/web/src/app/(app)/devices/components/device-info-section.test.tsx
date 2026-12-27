/**
 * The device card's primary user (17tkuw6hr64; Figma IAM 6.3, 6.4, 6.5, 6.7): its cells in each state, where they stand
 * in the desktop grid, and the card as it was while client identity is off. The card draws two layouts at once (the
 * narrow and the desktop one), and CSS shows one: each is read on its own.
 */
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDate, formatTimeWithSeconds } from '@/lib/format-date';
import { asInstant } from '@/lib/graphql-scalars';
import type { DevicePrimaryUserCard, DevicePrimaryUserMenu } from '../hooks/use-device-primary-user-menu';
import type { Device } from '../types/device.types';

// Reads the user who enrolled the device.
vi.mock('./device-added-by-cell', () => ({ DeviceAddedByCell: () => <div>Kim Lee|Added by</div> }));

import { DeviceInfoSection } from './device-info-section';

const DEVICE = {
  id: 'node-m-1',
  machineId: 'm-1',
  hostname: 'NW-LT-0455',
  type: 'LAPTOP',
  organization: 'Northwind Logistics',
  organizationId: 'org-nw',
  registeredAt: '2026-08-01T08:00:00Z',
  updatedAt: '2026-12-24T12:00:00Z',
} as unknown as Device;

const ADDED_ON = asInstant('2026-09-02T09:41:00Z');
const PRIYA: DevicePrimaryUserCard = {
  use: 'PRIMARY_USER',
  person: { id: 'p-priya', name: 'Priya Raman' },
  addedBy: 'Kai Novak',
  addedOn: ADDED_ON,
};
const free = (use: string): DevicePrimaryUserCard => ({ use, person: null, addedBy: null, addedOn: null });

const NEW_LABELS = ['Primary User', 'Primary User Added By', 'Primary User Added On', 'Use'];

let container: HTMLDivElement;
let root: Root;

function render(primaryUser: DevicePrimaryUserMenu['card'], { loading = false } = {}) {
  act(() =>
    root.render(
      <LoadingWhen loading={loading}>
        <DeviceInfoSection device={loading ? null : DEVICE} primaryUser={primaryUser} />
      </LoadingWhen>,
    ),
  );
}

/** A layout's rows, each as its cells' labels; a column kept empty is ''. */
function rows(layout: 'narrow' | 'desktop'): string[][] {
  const [narrow, desktop] = [...(container.querySelector('.bg-ods-card')?.children ?? [])];
  const card = layout === 'narrow' ? narrow : desktop;
  return [...(card?.children ?? [])].map(row =>
    [...row.children].map(cell => cell.querySelector('p')?.textContent ?? cell.textContent?.split('|')[1] ?? ''),
  );
}
const newLabels = (layout: 'narrow' | 'desktop') =>
  rows(layout).flatMap(row => row.filter(label => NEW_LABELS.includes(label)));
/** The desktop layout's value over a label. */
function value(label: string) {
  const desktop = container.querySelector('.bg-ods-card')?.children[1];
  return [...(desktop?.querySelectorAll('p') ?? [])].find(node => node.textContent === label)?.previousElementSibling;
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('a device with a primary user', () => {
  it('stands who, by whom and when beside the customer, and moves Added by one row down', () => {
    render(PRIYA);

    expect(rows('desktop').slice(1, 3)).toEqual([
      ['Customer ID (Site)', 'Primary User', 'Primary User Added By', 'Primary User Added On'],
      ['Registered', 'Updated', '', 'Added by'],
    ]);
    expect(value('Primary User')?.textContent).toBe('Priya Raman');
    expect(value('Primary User')?.querySelector('a')?.getAttribute('href')).toContain('p-priya');
    expect(value('Primary User Added By')?.textContent).toBe('Kai Novak');
    expect(value('Primary User Added On')?.textContent).toBe(
      `${formatDate(ADDED_ON)} ${formatTimeWithSeconds(ADDED_ON)}`,
    );
  });

  it('gives the narrow card a row for the person and one for who added them and when', () => {
    render(PRIYA);

    expect(rows('narrow')).toContainEqual(['Primary User']);
    expect(rows('narrow')).toContainEqual(['Primary User Added By', 'Primary User Added On']);
  });

  it('reads the empty mark for a time the directory does not give', () => {
    render({ ...PRIYA, addedBy: 'From the directory', addedOn: null });

    expect(value('Primary User Added By')?.textContent).toBe('From the directory');
    expect(value('Primary User Added On')?.textContent).toBe('—');
  });

  it('never says there is none when the answer does not name the person', () => {
    render(free('PRIMARY_USER'));

    expect(value('Primary User')?.textContent).toBe('—');
    expect(container.textContent).not.toContain('No primary user');
  });
});

describe('a device without one', () => {
  it.each([
    ['SPARE', 'Spare'],
    ['SHARED', 'Shared'],
  ])('says so and what it is for: %s', (use, label) => {
    render(free(use));

    expect(rows('desktop')[1]).toEqual(['Customer ID (Site)', 'Primary User', 'Use', '']);
    expect(rows('narrow')).toContainEqual(['Primary User', 'Use']);
    expect(value('Primary User')?.textContent).toBe('No primary user');
    expect(value('Use')?.textContent).toBe(label);
  });

  it('has no Use when nobody decided', () => {
    render(free('UNASSIGNED'));

    expect(rows('desktop')[1]).toEqual(['Customer ID (Site)', 'Primary User', '', '']);
    expect(newLabels('narrow')).toEqual(['Primary User']);
    expect(value('Primary User')?.textContent).toBe('No primary user');
  });
});

it('says a failed read, and keeps the rest of the card', () => {
  render('unread');

  expect(value('Primary User')?.textContent).toBe("Couldn't load");
  expect(newLabels('desktop')).toEqual(['Primary User']);
  expect(value('Hostname')?.textContent).toBe('NW-LT-0455');
});

it('stands bars in the cells of a primary user while it is read', () => {
  render('loading');

  expect(newLabels('desktop')).toEqual(['Primary User', 'Primary User Added By', 'Primary User Added On']);
  expect(container.textContent).not.toContain('No primary user');
});

it('draws no answer that landed before the device', () => {
  render(PRIYA, { loading: true });

  expect(container.textContent).not.toContain('Priya Raman');
  expect(newLabels('desktop')).toEqual(['Primary User', 'Primary User Added By', 'Primary User Added On']);
});

it('is the card it was while client identity is off', () => {
  render(null);

  expect(newLabels('desktop')).toEqual([]);
  expect(newLabels('narrow')).toEqual([]);
  expect(rows('desktop').slice(1, 3)).toEqual([
    ['Customer ID (Site)', '', '', 'Added by'],
    ['Registered', 'Updated', '', ''],
  ]);
});

// The flag is not on in every environment, so a guess would flash the other card somewhere.
it.each([false, true])('draws only what both cards have until the flag answers (device loading: %s)', loading => {
  /** Each drawn cell with its place; the narrow card's rows may move apart, so there only the cells count. */
  const cells = () => [
    ...rows('narrow').flat(),
    ...rows('desktop').flatMap((row, y) => row.map((label, x) => label && `${label} at ${y}:${x}`)),
  ];
  render('unanswered', { loading });
  const before = cells();
  expect(rows('desktop').slice(1, 3)).toEqual([
    ['Customer ID (Site)', '', '', ''],
    ['Registered', 'Updated', '', ''],
  ]);

  render(null, { loading });
  expect(cells()).toEqual(expect.arrayContaining(before));
  render('loading', { loading });
  expect(cells()).toEqual(expect.arrayContaining(before));
});
