import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { ResolveIncidentGroupDialog } from './resolve-incident-group-dialog';

vi.mock('./use-open-incident-members', () => ({
  useOpenIncidentMembers: () => ({
    truncated: true,
    members: Array.from({ length: 100 }, (_, i) => ({
      id: toGlobalId('Insight', String(i)),
      insightId: String(i),
      deviceName: 'Test device',
    })),
  }),
}));
vi.mock('@/app/components/shared', () => ({
  ContentErrorBoundary: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@/app/components/shared/simple-modal', () => ({
  SimpleModal: ({ children, footer }: { children: ReactNode; footer: ReactNode }) => (
    <>
      {children}
      {footer}
    </>
  ),
}));

it('shows a selected finding outside the first 100 and lets the user deselect it', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  const target = { id: 'group', insightGroupId: 'g-1', title: 'Test', insightIds: [toGlobalId('Insight', 'off-page')] };
  const onResolve = vi.fn();
  await act(async () =>
    root.render(
      <ResolveIncidentGroupDialog target={target} onClose={vi.fn()} onResolve={onResolve} isPending={false} />,
    ),
  );
  expect(container.textContent).toContain('off-page');
  const selected = container.querySelector<HTMLElement>('#resolve-off-page');
  expect(selected).toBeTruthy();
  await act(async () => selected?.click());
  const confirm = [...container.querySelectorAll('button')].find(button => button.textContent?.includes('Resolve 0'));
  expect(confirm?.disabled).toBe(true);
  expect(onResolve).not.toHaveBeenCalled();
  act(() => root.unmount());
});
