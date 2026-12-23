import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { NotificationSettingGroup } from '@/generated/schema-enums';
import { NotificationSettingsModal } from './notification-settings-modal';

const { commit } = vi.hoisted(() => ({ commit: vi.fn() }));

vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useLazyLoadQuery: () => ({
    notificationSettings: {
      enabled: true,
      typeSettings: [
        { group: NotificationSettingGroup.MINGO_MESSAGES, label: 'New messages from Mingo', enabled: true },
        { group: NotificationSettingGroup.MINGO_MEMORY, label: 'Memory updates', enabled: true },
      ],
    },
  }),
  useMutation: () => [commit, false],
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

it('uses the server label and saves the Memory setting separately from Mingo messages', async () => {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);

  try {
    await act(async () => root.render(<NotificationSettingsModal onClose={vi.fn()} />));

    const memory = document.querySelector<HTMLButtonElement>('#notification-group-MINGO_MEMORY');
    const messages = document.querySelector<HTMLButtonElement>('#notification-group-MINGO_MESSAGES');
    expect(memory?.closest('label')?.textContent).toBe('Memory updates');
    expect(memory?.getAttribute('aria-checked')).toBe('true');
    expect(messages?.getAttribute('aria-checked')).toBe('true');

    const save = Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Save');
    await act(async () => memory?.click());
    await act(async () => save?.click());

    expect(commit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        variables: {
          enabled: true,
          typeSettings: [
            { group: NotificationSettingGroup.MINGO_MESSAGES, enabled: true },
            { group: NotificationSettingGroup.MINGO_MEMORY, enabled: false },
          ],
        },
      }),
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
