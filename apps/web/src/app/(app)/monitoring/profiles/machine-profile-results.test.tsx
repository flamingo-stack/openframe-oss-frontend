/**
 * The profiles on a device's MDM tab: a failed profile's row menu sends it to the device again (Figma 6311:310751).
 * The tab is on the device already, so the menu has no Open Device, and a row with nothing to offer has no menu.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import type { Instant } from '@/lib/graphql-scalars';
import type { ProfileResultRow } from './profile-result-row';

const { commit, toast } = vi.hoisted(() => ({ commit: vi.fn(async () => {}), toast: vi.fn() }));
vi.mock('./use-profile-mutations', () => ({ useRetryProfile: () => ({ isPending: false, commit }) }));
vi.mock('./use-profile-incidents', () => ({ useProfileIncidents: () => new Map() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
// The row menu as plain buttons, so a test can choose an action.
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ActionsMenuDropdown: ({ groups }: { groups: { items: { id: string; label: string; onClick?: () => void }[] }[] }) => (
    <>
      {groups
        .flatMap(group => group.items)
        .map(item => (
          <button key={item.id} type="button" onClick={item.onClick}>
            {item.label}
          </button>
        ))}
    </>
  ),
}));

import { MachineProfileResults } from './machine-profile-results';

const row = (fields: Partial<ProfileResultRow> & Pick<ProfileResultRow, 'key' | 'name' | 'status'>) => ({
  profileId: null,
  machineId: 'm-1',
  customer: null,
  detail: null,
  updatedAt: '2026-11-27T09:14:00Z' as Instant,
  incidentId: null,
  ...fields,
});

const rows: ProfileResultRow[] = [
  row({ key: 'built-in', name: 'Disk encryption', status: 'FAILED' }),
  row({ key: 'p-2', profileId: 'p-2', name: 'Turn off Windows Spotlight', status: 'FAILED' }),
  row({ key: 'p-3', profileId: 'p-3', name: 'Block writing to USB drives', status: 'VERIFYING' }),
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  stubLayoutApis();
  answerTableFlag('off');
  commit.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const buttons = (label: string) =>
  [...container.querySelectorAll('button')].filter(element => element.textContent?.trim() === label);

it('offers Retry Profile on a failed profile only, and sends it to this device', async () => {
  act(() => root.render(<MachineProfileResults rows={rows} loading={false} refresh={null} />));

  // The built-in profile has no id to retry by; a profile still verifying has nothing to retry.
  expect(buttons('Retry Profile')).toHaveLength(1);
  expect(buttons('Open Device')).toHaveLength(0);

  await act(async () => buttons('Retry Profile')[0]?.click());
  expect(commit).toHaveBeenCalledWith('p-2', 'm-1');
  expect(toast).toHaveBeenCalledWith({ title: 'Profile retry requested', variant: 'success' });
});
