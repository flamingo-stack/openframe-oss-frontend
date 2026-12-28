import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DirectoryAccessState } from '@/generated/schema-enums';

const { commit, toast } = vi.hoisted(() => ({ commit: vi.fn(), toast: vi.fn() }));

vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useMutation: () => [commit, false],
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast, dismiss: vi.fn() }),
}));

import { useCheckConnection } from './use-check-connection';

let root: Root;
let hook: ReturnType<typeof useCheckConnection>;

function Probe({ onRender }: { onRender: (current: ReturnType<typeof useCheckConnection>) => void }) {
  const current = useCheckConnection('connection-1');
  useEffect(() => {
    onRender(current);
  });
  return null;
}

function checkAnswers(state: string) {
  commit.mockImplementation(({ onCompleted }) =>
    onCompleted({
      checkDirectoryConnection: {
        connection: { id: 'connection-1', access: { state, capabilities: [] } },
        userErrors: [],
      },
    }),
  );
  act(() => hook.check());
}

describe('useCheckConnection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    root = createRoot(document.createElement('div'));
    act(() =>
      root.render(
        <Probe
          onRender={current => {
            hook = current;
          }}
        />,
      ),
    );
  });

  afterEach(() => act(() => root.unmount()));

  it('does not call a pending tenant a failed check', () => {
    checkAnswers(DirectoryAccessState.PENDING);
    expect(hook.verdict).toMatchObject({ kind: 'answered', access: { state: DirectoryAccessState.PENDING } });
    expect(toast).not.toHaveBeenCalled();
  });

  it('reports a refused tenant as a failed check', () => {
    checkAnswers(DirectoryAccessState.NOT_AUTHORISED);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Connection check failed' }));
  });
});
