/** What the hub pins, as this app offers it: read from the chat's own commands, and started as a tap on any chip is. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useMingoLauncherStore } from '../stores/mingo-launcher-store';
import { useMingoPinnedCommands } from './use-mingo-pinned-commands';

const PINNED = { id: 'what-can-you-do', label: 'What can you do?', playbook: '/what-can-you-do' };
const lib = vi.hoisted(() => ({ asked: vi.fn(), commandsUrl: undefined as string | undefined }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', async importOriginal => ({
  ...(await importOriginal<object>()),
  usePinnedCommands: (url: string | undefined) => {
    lib.asked(url);
    return { commands: url ? [PINNED] : [], loading: false };
  },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/contexts', async importOriginal => ({
  ...(await importOriginal<object>()),
  useChatRuntime: () => (lib.commandsUrl ? { endpoints: { commandsUrl: lib.commandsUrl } } : null),
}));

function Buttons() {
  const { commands, onStart } = useMingoPinnedCommands();
  return commands.map(command => (
    <button key={command.id} type="button" onClick={() => onStart(command)}>
      {command.label}
    </button>
  ));
}

it("sends the command's words in a new chat with its playbook beside them; without a chat there is none", () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => root.render(<Buttons />));
  expect(container.innerHTML).toBe('');
  expect(lib.asked).toHaveBeenLastCalledWith(undefined);

  lib.commandsUrl = 'https://hub.example/content/api/commands';
  act(() => root.render(<Buttons />));
  expect(lib.asked).toHaveBeenLastCalledWith(lib.commandsUrl);
  act(() => container.querySelector('button')?.click());
  expect(useMingoLauncherStore.getState().dockRequest).toEqual({
    kind: 'prompt',
    prompt: PINNED.label,
    playbook: { ref: PINNED.playbook, start: 'chip' },
  });
  act(() => root.unmount());
});
