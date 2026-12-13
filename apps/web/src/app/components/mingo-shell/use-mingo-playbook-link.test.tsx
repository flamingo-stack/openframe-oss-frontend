import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { useMingoPlaybookLink } from './use-mingo-playbook-link';

const shell = vi.hoisted(() => ({ pending: null as string | null, arrived: [] as (() => void)[] }));

vi.mock('@/lib/platform', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isDesktopShell: () => true,
}));
vi.mock('@/lib/native-shell', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  onDesktopMingoLink: (callback: () => void) => {
    shell.arrived.push(callback);
    return Promise.resolve(true);
  },
  takeDesktopMingoCommand: () => {
    const command = shell.pending;
    shell.pending = null;
    return Promise.resolve(command);
  },
}));

function Dock() {
  useMingoPlaybookLink();
  return null;
}

let root: Root;
const mountDock = () =>
  act(async () => {
    root = createRoot(document.createElement('div'));
    root.render(<Dock />);
    await Promise.resolve();
  });
const pendingDraft = () => {
  const request = useMingoLauncherStore.getState().dockRequest;
  return request?.kind === 'draft' ? request.draft.text : request;
};

beforeEach(() => {
  shell.pending = null;
  useMingoLauncherStore.setState({ dockRequest: null, dockMounted: true });
});
afterEach(() => act(() => root.unmount()));

it('writes the command of a link in a new chat, whether it came before the page or while it runs', async () => {
  shell.pending = '/opensec sharepoint-toolshell';
  await mountDock();
  await vi.waitFor(() => expect(pendingDraft()).toBe('/opensec sharepoint-toolshell'));

  // A dock that mounts again takes what waits, and does not subscribe twice.
  act(() => root.unmount());
  await mountDock();
  expect(shell.arrived).toHaveLength(1);

  shell.pending = '/disk-cleanup';
  act(() => shell.arrived[0]());
  await vi.waitFor(() => expect(pendingDraft()).toBe('/disk-cleanup'));
});

it('leaves the command with the shell while Mingo cannot be opened', async () => {
  await mountDock();
  useMingoLauncherStore.setState({ dockMounted: false });
  shell.pending = '/disk-cleanup';
  act(() => shell.arrived[0]());
  expect(shell.pending).toBe('/disk-cleanup');
  expect(pendingDraft()).toBeNull();
});
