/**
 * The Join Profiles modal (17tkuw6hqk3; Figma "IAM 20261225" 2.3, 2.5, 4.2, 4.6, 10.5) over the real Relay store and a
 * server that answers as the contract says: a pair with a directory account asks nothing and joins into the suggested
 * profile, two contacts are picked from, a pair that cannot be joined says why, and how a refused join ends.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const toast = vi.hoisted(() => vi.fn());
const markListChanged = vi.hoisted(() => vi.fn());
/** `useMdUp()`: `undefined` until the media query answers, false on a phone. */
const breakpoint = vi.hoisted(() => ({ mdUp: true as boolean | undefined }));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
  useMdUp: () => breakpoint.mdUp,
}));
vi.mock('@/lib/list-refresh', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  markListChanged,
}));
// Vitest runs no Relay Babel transform: the tags resolve to their compiled artifacts.
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});

import { JoinProfilesModal } from './join-profiles-modal';
import { contact, JoinServer, synced } from './join.fixtures';

let server: JoinServer;
let requests: { name: string; variables: Record<string, unknown> }[];
let container: HTMLDivElement;
let root: Root;
const onClose = vi.fn();
const onJoined = vi.fn();

const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });

async function open(firstId: string, secondId: string) {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      return server.answer(request.name, variables) as never;
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <JoinProfilesModal firstId={firstId} secondId={secondId} onClose={onClose} onJoined={onJoined} />
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
  await settle();
}

const text = () => document.body.textContent ?? '';
const button = (label: string) =>
  [...document.body.querySelectorAll('button')].find(element => element.textContent?.trim() === label);
/** A choice by its label: its options, as "(x) label" for the ticked one. */
const choice = (label: string) =>
  [...document.body.querySelectorAll('[role="radiogroup"]')].find(group => {
    const labelId = group.getAttribute('aria-labelledby');
    return (labelId ? document.getElementById(labelId)?.textContent : group.getAttribute('aria-label')) === label;
  });
const radios = (label: string) => [...(choice(label)?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
const ticked = (label: string) => radios(label).findIndex(radio => radio.getAttribute('aria-checked') === 'true');
async function press(element: HTMLElement | null | undefined) {
  expect(element).toBeTruthy();
  act(() => element?.click());
  await settle();
  await settle();
}
const sent = (name: string) => requests.filter(request => request.name === name).map(({ variables }) => variables);

beforeEach(() => {
  stubLayoutApis();
  vi.clearAllMocks();
  breakpoint.mdUp = true;
  server = new JoinServer();
  requests = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('a directory profile and one added by hand (2.3)', () => {
  beforeEach(() => {
    server.add(synced('p-s', 'Dana Reyes', { jobTitle: 'Accountant' }), contact('p-h', 'Dana Reyes'));
    server.suggestedKeepId = 'p-s';
  });

  it('says what the two become and where the name comes from, and asks nothing', async () => {
    await open('p-s', 'p-h');

    expect(text()).toContain(
      'The two Dana Reyes profiles become one at Northwind Logistics. ' +
        'It keeps the accounts, phones, emails, devices and tickets of both.',
    );
    expect(text()).toContain('Name and job title come from Microsoft 365: Dana Reyes, Accountant.');
    expect(text()).toContain("You can't undo this.");
    expect(document.body.querySelectorAll('[role="radiogroup"]')).toHaveLength(0);
    expect(sent('joinProfilesModalQuery')).toEqual([{ firstId: 'p-s', secondId: 'p-h' }]);
  });

  // Opened from the contact's own page, the contact is the first of the two.
  it.each([
    ['p-s', 'p-h'],
    ['p-h', 'p-s'],
  ])('joins into the suggested profile, whichever is first (%s, %s)', async (firstId, secondId) => {
    await open(firstId, secondId);
    await press(button('Join Profiles'));
    expect(sent('useJoinProfilesMutation')).toEqual([
      {
        input: { keepId: 'p-s', foldId: 'p-h', displayNameFrom: 'KEPT_PROFILE', jobTitleFrom: 'KEPT_PROFILE' },
      },
    ]);
  });

  it('closes on a join that landed, says so, reads the lists again and hands over the kept profile', async () => {
    await open('p-s', 'p-h');
    await press(button('Join Profiles'));

    expect(toast).toHaveBeenCalledWith({
      title: 'Profiles joined',
      description: 'The Dana Reyes profile added by hand is now part of Dana Reyes.',
      variant: 'success',
    });
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onJoined).toHaveBeenCalledWith('p-s');
  });

  it('stays open on a refusal the pair survives, and reads the preview again', async () => {
    server.refusals = [[{ code: 'JOIN_CHANGED_MEANWHILE', message: 'Changed.' }]];
    await open('p-s', 'p-h');
    await press(button('Join Profiles'));

    expect(toast).toHaveBeenCalledWith({
      title: 'Profiles not joined',
      description: 'One of them changed while joining. Nothing was saved. Try again.',
      variant: 'destructive',
    });
    expect(sent('joinProfilesModalQuery')).toHaveLength(2);
    expect(onClose).not.toHaveBeenCalled();
    expect(button('Join Profiles')?.disabled).toBe(false);

    await press(button('Join Profiles'));
    expect(onJoined).toHaveBeenCalledWith('p-s');
  });

  it('closes when one of the two was joined or removed meanwhile, on the join and on the read', async () => {
    const gone = {
      title: 'Profiles not joined',
      description: 'One of them was already joined or removed.',
      variant: 'info',
    };
    server.refusals = [[{ code: 'PROFILE_FOLDED', message: 'Folded.' }]];
    await open('p-s', 'p-h');
    await press(button('Join Profiles'));
    expect(toast).toHaveBeenCalledWith(gone);
    expect(markListChanged).toHaveBeenCalledWith('directoryUsers');
    expect(onClose).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    act(() => root.render(null));
    server.previewError = 'BAD_REQUEST';
    await open('p-s', 'p-h');
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(gone);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onJoined).not.toHaveBeenCalled();
  });

  it('offers Retry when the read itself failed', async () => {
    server.previewError = 'INTERNAL_ERROR';
    await open('p-s', 'p-h');
    expect(text()).toContain("Couldn't read these two profiles.");
    expect(onClose).not.toHaveBeenCalled();
    expect(button('Join Profiles')?.disabled).toBe(true);

    server.previewError = null;
    await press(button('Retry'));
    expect(text()).toContain('Name and job title come from Microsoft 365');
    expect(button('Join Profiles')?.disabled).toBe(false);
  });
});

describe('two contacts (4.6)', () => {
  beforeEach(() => {
    server.add(
      contact('p-1', 'Olivia Grant', { jobTitle: 'Office Manager', createdAt: '2026-09-01T10:00:00Z' }),
      contact('p-2', 'Liv Grant', { createdAt: '2026-10-01T10:00:00Z' }),
    );
    server.suggestedKeepId = 'p-1';
  });

  it('asks for the name and the title too, and sends what was picked', async () => {
    await open('p-1', 'p-2');

    expect(radios('Join into').map(radio => radio.closest('label')?.textContent)).toEqual([
      'Olivia Grant (added first)',
      'Liv Grant',
    ]);
    expect(ticked('Name')).toBe(0);
    expect(radios('Job title').map(radio => radio.closest('label')?.textContent)).toEqual([
      'Office Manager',
      'No job title',
    ]);
    expect(text()).toContain("You can't undo this.");

    await press(radios('Name')[1]);
    await press(button('Join Profiles'));
    expect(sent('useJoinProfilesMutation')).toEqual([
      {
        input: { keepId: 'p-1', foldId: 'p-2', displayNameFrom: 'OTHER_PROFILE', jobTitleFrom: 'KEPT_PROFILE' },
      },
    ]);
  });

  it.each([
    ['side by side before the width is known, so a desktop does not reflow', undefined, 'horizontal'],
    ['one under the other on a phone', false, 'vertical'],
  ])('draws the two options %s', async (_, mdUp, orientation) => {
    breakpoint.mdUp = mdUp;
    await open('p-1', 'p-2');
    expect(choice('Join into')?.getAttribute('aria-orientation')).toBe(orientation);
  });

  // On a short screen the choices scroll: a warning among them would be out of view while Join is not.
  it('keeps the warning out of the part that scrolls', async () => {
    await open('p-1', 'p-2');
    const warning = [...document.body.querySelectorAll('p')].find(line => line.textContent === "You can't undo this.");
    expect(choice('Join into')?.closest('.overflow-y-auto')).toBeTruthy();
    expect(warning).toBeTruthy();
    expect(warning?.closest('.overflow-y-auto')).toBeNull();
  });

  it('keeps a picked name on the person it is of when the profile that stays changes', async () => {
    await open('p-1', 'p-2');
    await press(radios('Name')[1]);
    await press(radios('Join into')[1]);

    expect(ticked('Name')).toBe(1);
    await press(button('Join Profiles'));
    // Liv Grant stays, and so does the name picked: it is the kept profile's own now.
    expect(sent('useJoinProfilesMutation')[0]?.input).toMatchObject({
      keepId: 'p-2',
      displayNameFrom: 'KEPT_PROFILE',
    });
  });
});

describe('a pair that cannot be joined (2.5)', () => {
  it('says why, and joins nothing', async () => {
    server.add(synced('p-1', 'Dana Reyes'), synced('p-2', 'Dana Reyes'));
    server.suggestedKeepId = 'p-1';
    server.blockedBy = 'SAME_DIRECTORY';
    await open('p-1', 'p-2');

    expect(text()).toContain(
      "Dana Reyes (p-1@northwind.test) and Dana Reyes (p-2@northwind.test) can't be joined: each has their own " +
        'Microsoft 365 account. To join them, unlink one of the accounts on its user page first.',
    );
    expect(document.body.querySelectorAll('[role="radiogroup"]')).toHaveLength(0);
    expect(text()).not.toContain("You can't undo this.");
    expect(button('Join Profiles')?.disabled).toBe(true);

    await press(button('Cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(sent('useJoinProfilesMutation')).toEqual([]);
  });
});
