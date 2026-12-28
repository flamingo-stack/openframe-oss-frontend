/** The chat an incident already has is asked of the chat backend, which wants View on Mingo (RBAC, CU-17tkuw6b73x). */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLatestIncidentDialog, useLatestIncidentDialogs } from './use-incident-dialogs';

const mocks = vi.hoisted(() => ({ access: 'shown' as 'loading' | 'shown' | 'hidden', post: vi.fn() }));
vi.mock('@/app/hooks/use-mingo-access', () => ({ useMingoAccess: () => mocks.access }));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: mocks.post } }));

function One() {
  return <p>{useLatestIncidentDialog('insight-1').data?.dialogId ?? 'none'}</p>;
}
const IDS = ['insight-1', 'insight-2'];
function Table() {
  const lookup = useLatestIncidentDialogs(IDS);
  return <p>{IDS.map(id => lookup[id]?.dialogId ?? 'none').join(' ')}</p>;
}

let container: HTMLDivElement;
let root: Root;

async function render(element: ReactNode) {
  await act(async () => {
    root.render(<QueryClientProvider client={new QueryClient()}>{element}</QueryClientProvider>);
  });
}

beforeEach(() => {
  mocks.access = 'shown';
  mocks.post.mockReset().mockImplementation((_path: string, { variables }: { variables: { incidentId: string } }) =>
    Promise.resolve({
      ok: true,
      data: { data: { activeIncidentDialog: { dialogId: `chat-of-${variables.incidentId}` } } },
    }),
  );
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

describe("an incident's open chat", () => {
  it('is looked up for a person who has Mingo', async () => {
    await render(<One />);
    await act(() => vi.waitFor(() => expect(container.textContent).toBe('chat-of-insight-1')));
    await render(<Table />);
    await act(() => vi.waitFor(() => expect(container.textContent).toBe('chat-of-insight-1 chat-of-insight-2')));
  });

  it.each(['loading', 'hidden'] as const)('is not asked while access to Mingo is %s', async access => {
    mocks.access = access;
    await render(<One />);
    await render(<Table />);
    expect(container.textContent).toBe('none none');
    expect(mocks.post).not.toHaveBeenCalled();
  });
});
