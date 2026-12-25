/**
 * New ticket's suggestions from the primary user of a device (17tkuw6e7w4; prototype tab 9): the picked person's devices
 * at the ticket's customer, the picked device's primary user, a warning under Device when the two disagree, and nothing
 * for a shared device. Suggestions are buttons; nothing fills itself.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const answers = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock('react-relay', async importOriginal => {
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => ({
      name: /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '',
    }),
    useLazyLoadQuery: (query: { name: string }) => answers.current[query.name],
    // The fragment's fields are read off the person as the case states them.
    readInlineData: (_fragment: unknown, person: unknown) => person,
  };
});

import { PrimaryUserMismatch } from './primary-user-mismatch';
import type { PersonOption } from './requester-form';
import { RequesterSuggestions, type SuggestionsProps } from './requester-suggestions';

const priya: PersonOption = { value: 'p-priya', label: 'Priya Shah', customers: [] };
const kai: PersonOption = { value: 'p-kai', label: 'Kai Novak', customers: [] };

const device = (id: string, name: string, organizationId = 'org-nw') => ({
  machine: { id: `Machine:${id}`, machineId: id, nickname: null, displayName: name, hostname: null, organizationId },
});
const priyasDevices = (...devices: ReturnType<typeof device>[]) => ({
  requesterSuggestionsPersonQuery: { profile: { id: 'p-priya', devices } },
});
const pickedDevice = (use: string, primaryUser: boolean) => ({
  usePickedDeviceUseQuery: {
    device: {
      id: 'Machine:m-1',
      machineId: 'm-1',
      nickname: null,
      displayName: 'NW-LT-0455',
      hostname: null,
      use,
      primaryUser: primaryUser
        ? {
            person: {
              id: 'p-priya',
              displayName: 'Priya Shah',
              email: 'priya@northwind.test',
              directoryAccounts: [{ id: 'a-1' }],
              customers: [{ organizationId: 'org-nw', name: 'Northwind Logistics' }],
            },
          }
        : null,
    },
  },
});

const onPickDevice = vi.fn();
const onPickPerson = vi.fn();

let container: HTMLDivElement;
let root: Root;

async function render(props: Partial<SuggestionsProps>) {
  await act(async () => {
    root.render(
      <RequesterSuggestions
        requester={null}
        organizationId="org-nw"
        deviceId={null}
        onPickDevice={onPickDevice}
        onPickPerson={onPickPerson}
        {...props}
      />,
    );
  });
}
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(element => element.getAttribute('aria-label') === label);

beforeEach(() => {
  answers.current = {};
  onPickDevice.mockReset();
  onPickPerson.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('RequesterSuggestions', () => {
  it("offers the person's only device at the ticket's customer", async () => {
    answers.current = priyasDevices(device('m-1', 'NW-LT-0455'), device('m-9', 'CT-LT-01', 'org-ct'));
    await render({ requester: priya });

    expect(container.textContent).toContain("Suggested device: NW-LT-0455 is Priya Shah's only device here.");
    expect(button('Use CT-LT-01 as the device')).toBeUndefined();
    act(() => button('Use NW-LT-0455 as the device')?.click());
    expect(onPickDevice).toHaveBeenCalledWith({ value: 'm-1', label: 'NW-LT-0455' });
  });

  it('says nothing for a person with no device there', async () => {
    answers.current = priyasDevices(device('m-9', 'CT-LT-01', 'org-ct'));
    await render({ requester: priya });

    expect(container.textContent).toBe('');
  });

  it("offers the device's primary user while no requester is picked", async () => {
    answers.current = pickedDevice('PRIMARY_USER', true);
    await render({ deviceId: 'm-1' });

    expect(container.textContent).toContain('Suggested requester: Priya Shah, the primary user of NW-LT-0455.');
    act(() => button('Use Priya Shah as the requester')?.click());
    expect(onPickPerson).toHaveBeenCalledWith({
      value: 'p-priya',
      label: 'Priya Shah',
      description: 'priya@northwind.test',
      customers: [{ organizationId: 'org-nw', name: 'Northwind Logistics' }],
    });
  });

  it('suggests nobody for a shared device', async () => {
    answers.current = pickedDevice('SHARED', true);
    await render({ deviceId: 'm-1' });

    expect(container.textContent).toBe('');
  });

  it('suggests no person once a requester is picked', async () => {
    answers.current = { ...priyasDevices(), ...pickedDevice('PRIMARY_USER', true) };
    await render({ requester: kai, deviceId: 'm-1' });

    expect(container.textContent).toBe('');
  });

  it('is quiet once the primary user is the requester', async () => {
    answers.current = { ...priyasDevices(device('m-1', 'NW-LT-0455')), ...pickedDevice('PRIMARY_USER', true) };
    await render({ requester: priya, deviceId: 'm-1' });

    expect(container.textContent).toBe('');
  });
});

describe('PrimaryUserMismatch', () => {
  async function renderMismatch(requester: PersonOption) {
    await act(async () => root.render(<PrimaryUserMismatch deviceId="m-1" requester={requester} />));
  }

  it('warns, and only warns, when the requester is not the primary user', async () => {
    answers.current = pickedDevice('PRIMARY_USER', true);
    await renderMismatch(kai);

    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      'Priya Shah is the primary user of NW-LT-0455. You can still save.',
    );
    expect(container.querySelector('button')).toBeNull();
  });

  it('is quiet for the primary user and for a shared device', async () => {
    answers.current = pickedDevice('PRIMARY_USER', true);
    await renderMismatch(priya);
    expect(container.textContent).toBe('');

    answers.current = pickedDevice('SHARED', true);
    await renderMismatch(kai);
    expect(container.textContent).toBe('');
  });
});
