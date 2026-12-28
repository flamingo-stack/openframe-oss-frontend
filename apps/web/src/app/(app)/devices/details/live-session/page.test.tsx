/** Watch live asks for a session only once its flag is on, its id is read and the person may open it (RBAC). */
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { afterEach, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: () => {} }) }));
vi.mock('@/app/hooks/use-required-id-param', () => ({ useRequiredIdParam: () => 'session-1' }));
vi.mock('@/app/(app)/devices/hooks/use-remote-session-watch-gate', () => ({ useRemoteSessionWatchGate: () => 'on' }));
vi.mock('@/app/(app)/devices/components/remote-sessions/live-session-view', () => ({
  LiveSessionView: ({ sessionId }: { sessionId: string | null }) => <p>{sessionId ?? 'nothing asked'}</p>,
}));

import LiveSessionPage from './page';

afterEach(unmountAll);

it.each([
  ['asks for nothing while it is not known who may watch', true, 'nothing asked'],
  ['asks for the session once it is', false, 'session-1'],
])('%s', (_name, waiting, shown) => {
  const { container } = mount(
    <LoadingWhen loading={waiting}>
      <LiveSessionPage />
    </LoadingWhen>,
  );
  expect(container.textContent).toBe(shown);
});
