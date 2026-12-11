import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const toast = vi.hoisted(() => vi.fn());
const commit = vi.hoisted(() => vi.fn());

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
// The `graphql` tag needs the Relay transform, which vitest lacks.
vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: vi.fn(), useMutation: () => [commit, false] }));

import { useHeldEmailActions } from './use-held-email-actions';

function DiscardButton() {
  const { discard } = useHeldEmailActions();
  return <button onClick={() => void discard('held-1')}>Discard</button>;
}

it('says a discard the gateway refused in plain words, not as transport text (QA MINOR 8)', async () => {
  commit.mockImplementation(({ onError }: { onError: (error: Error) => void }) =>
    onError(new Error('Relay fetch failed: 502 Bad Gateway')),
  );
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<DiscardButton />));

  await act(async () => container.querySelector('button')?.click());

  expect(toast).toHaveBeenCalledWith({
    title: "Couldn't discard the email",
    description: 'The request did not go through. Try again in a moment; if it keeps failing, contact support.',
    variant: 'destructive',
  });
  act(() => root.unmount());
  container.remove();
});
