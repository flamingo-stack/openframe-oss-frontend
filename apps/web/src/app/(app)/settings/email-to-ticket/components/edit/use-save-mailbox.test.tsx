'use no memo';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useForm } from 'react-hook-form';
import { expect, it, vi } from 'vitest';
import { EMPTY_MAILBOX_SETTINGS, type MailboxSettingsFormData } from '../form/mailbox-defaults';

const toast = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
const blockList = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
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

const STORED = [{ id: 'e1', value: 'a.com' }];

function Form() {
  const form = useForm<MailboxSettingsFormData>({
    defaultValues: { ...EMPTY_MAILBOX_SETTINGS, blockList: [{ value: 'refused' }] },
  });
  const { save } = useSaveMailbox({ mailboxId: 'mailbox-1', form, storedEntries: STORED });
  return (
    <>
      <button onClick={() => save(form.getValues())}>Save Mailbox</button>
      <output>{form.formState.errors.blockList?.[0]?.value?.message}</output>
    </>
  );
}

it('marks the refused row though a removal failed in the same save, and stays on the page', async () => {
  blockList.add.mockResolvedValue({ error: 'Not a sender' });
  blockList.remove.mockResolvedValue({ error: 'Could not remove a.com' });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<Form />));

  await act(async () => container.querySelector('button')?.click());

  expect(container.querySelector('output')?.textContent).toBe('Not a sender');
  expect(toast).toHaveBeenCalledTimes(1);
  expect(toast).toHaveBeenCalledWith(
    expect.objectContaining({ title: 'Could not save the mailbox', description: 'Could not remove a.com' }),
  );
  expect(replace).not.toHaveBeenCalled();
  act(() => root.unmount());
  container.remove();
});
