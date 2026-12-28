'use no memo';

// Edit Mailbox's Block list as it renders: the real form, schema and rows, the server's answers mocked.

import { zodResolver } from '@hookform/resolvers/zod';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useForm } from 'react-hook-form';
import { expect, it, vi } from 'vitest';
import { BlockListFields } from '../form/block-list-fields';
import { EMPTY_MAILBOX_SETTINGS, type MailboxSettingsFormData, mailboxSettingsSchema } from '../form/mailbox-defaults';

const toast = vi.hoisted(() => vi.fn());
const blockList = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
// The `graphql` tag needs the Relay transform, which vitest lacks. Every update of the settings is taken.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: vi.fn(),
  useMutation: () => [
    ({ onCompleted }: { onCompleted: (answer: unknown) => void }) => onCompleted({ updateMailbox: { userErrors: [] } }),
    false,
  ],
}));
vi.mock('./use-block-list-mutations', () => ({ useBlockListMutations: () => blockList }));

import { useSaveMailbox } from './use-save-mailbox';

function Form() {
  const form = useForm<MailboxSettingsFormData>({
    resolver: zodResolver(mailboxSettingsSchema),
    defaultValues: { ...EMPTY_MAILBOX_SETTINGS, blockList: [{ value: 'b@example.com' }, { value: 'c@example.com' }] },
  });
  const { save, busy } = useSaveMailbox({ mailboxId: 'm1', form, storedEntries: [] });
  return (
    <>
      <button type="button" onClick={form.handleSubmit(save)}>
        Save Mailbox
      </button>
      <BlockListFields control={form.control} disabled={busy} />
    </>
  );
}

it('marks the row the server refused as already in the Block list after a partial save (QA 17tkuw6e4jr)', async () => {
  // Another tab added b@example.com after this page opened: the server refuses it in the duplicate check's words.
  blockList.add.mockImplementation(async (value: string) =>
    value === 'b@example.com'
      ? { error: 'This sender is already in the Block list.' }
      : { entry: { id: `new-${value}`, value } },
  );
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<Form />));

  await act(async () => container.querySelector('button')?.click());

  const rows = [...container.querySelectorAll('input')].map(input => input.closest('.items-start')?.textContent ?? '');
  expect(rows).toEqual(['This sender is already in the Block list.', '']);
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Mailbox saved in part' }));
  act(() => root.unmount());
  container.remove();
});
