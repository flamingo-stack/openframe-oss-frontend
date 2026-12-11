'use no memo';

/**
 * Edit Mailbox over a Block list longer than one page (QA D12): the form stays locked and drawn as loading until every
 * page is in, then it opens with all the rows.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useWatch } from 'react-hook-form';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BlockListFields } from '../form/block-list-fields';
import type { MailboxPageFrame } from '../shared/mailbox-page-frame';

const relay = vi.hoisted(() => ({ data: {} as unknown }));
const wholeList = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useFragment: (_fragment: unknown, ref: unknown) => ref,
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
  useLazyLoadQuery: () => relay.data,
  useMutation: () => [vi.fn(), false],
}));
vi.mock('./use-whole-block-list', () => ({ useWholeBlockList: wholeList }));
vi.mock('../sign-in/send-as-sign-in-card', () => ({ SendAsSignInCard: () => null }));
vi.mock('../form/mailbox-defaults-fields', () => ({ MailboxDefaultsFields: () => null }));
vi.mock('../form/block-list-fields', () => ({
  BlockListFields: ({ control }: Parameters<typeof BlockListFields>[0]) => (
    <output>{useWatch({ control, name: 'blockList' }).length}</output>
  ),
}));
vi.mock('../shared/mailbox-page-frame', () => ({
  SAVE_MAILBOX_ACTION: { label: 'Save Mailbox' },
  MailboxPageFrame: ({ actions, children }: Parameters<typeof MailboxPageFrame>[0]) => (
    <>
      {actions?.map(action => (
        <button key={String(action.label)} disabled={action.disabled}>
          {action.label}
        </button>
      ))}
      {children}
    </>
  ),
}));

import { EditMailboxView } from './edit-mailbox-view';

const entries = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `e${index}`, value: `spam-${index}.test` }));

let container: HTMLDivElement;
let root: Root;
const show = () => act(async () => root.render(<EditMailboxView id="mailbox-1" />));
const save = () => container.querySelector('button');
const loading = () => container.querySelector('[aria-busy="true"]') !== null;

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
  relay.data = {
    mailbox: { id: 'mailbox-1', setUpAt: '2026-11-19T10:00:00Z' },
    emailBlockList: {
      edges: entries(100).map(node => ({ node })),
      pageInfo: { hasNextPage: true, endCursor: 'c-100' },
    },
  };
});

afterEach(() => act(() => root.unmount()));

it('keeps Save locked until the last page of the Block list is in, then opens with every row', async () => {
  wholeList.mockReturnValue(null);
  await show();
  expect(wholeList).toHaveBeenLastCalledWith(
    expect.objectContaining({ mailboxId: 'mailbox-1', hasNextPage: true, endCursor: 'c-100', enabled: true }),
  );
  expect(save()?.disabled).toBe(true);
  expect(loading()).toBe(true);
  expect(container.querySelector('output')?.textContent).toBe('0');

  wholeList.mockReturnValue(entries(105));
  await show();
  expect(save()?.disabled).toBe(false);
  expect(loading()).toBe(false);
  expect(container.querySelector('output')?.textContent).toBe('105');
});

it('reads no further pages of a mailbox on its way to the setup page', async () => {
  relay.data = { ...(relay.data as object), mailbox: { id: 'mailbox-1', setUpAt: null } };
  wholeList.mockReturnValue(null);
  await show();
  expect(wholeList).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
  expect(save()?.disabled).toBe(true);
});
