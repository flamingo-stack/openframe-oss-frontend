/**
 * The profiles on a device's MDM tab: a failed profile's row menu sends it to the device again and opens its incident
 * (Figma 6311:310751). The tab is on the device already, so the menu has no Open Device, and a row with nothing to offer has no menu. The
 * built-in Disk encryption row opens the Disk encryption page, which is there only with Windows MDM on.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import type { Instant } from '@/lib/graphql-scalars';
import { toGlobalId } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import type { ProfileResultRow } from './profile-result-row';

// RBAC (CU-17tkuw6b73x): every action's requirement met unless a test denies its permission.
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', async importOriginal => ({
  ...(await importOriginal<object>()),
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
const { commit, push, toast, gate, opened } = vi.hoisted(() => ({
  commit: vi.fn(async () => {}),
  push: vi.fn(),
  toast: vi.fn(),
  gate: { current: 'on' as FeatureFlagGate },
  opened: [] as string[],
}));
vi.mock('@/lib/open-in-new-tab', () => ({ openInNewTab: (href: string) => () => opened.push(href) }));
vi.mock('@/app/(app)/devices/mdm/hooks/use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => gate.current }));
vi.mock('./use-profile-mutations', () => ({ useRetryProfile: () => ({ isPending: false, commit }) }));
vi.mock('./use-profile-incidents', () => ({ useProfileIncidents: () => new Map() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
type MenuItem = { id: string; label: string; onClick?: () => void; requires?: { met: boolean; reason: string } };
// The row menu as plain buttons, so a test can choose an action; an unmet requirement disables it with its reason.
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ActionsMenuDropdown: ({ groups }: { groups: { items: MenuItem[] }[] }) => (
    <>
      {groups
        .flatMap(group => group.items)
        .map(item => (
          <button
            key={item.id}
            type="button"
            disabled={item.requires?.met === false}
            title={item.requires?.met === false ? item.requires.reason : undefined}
            onClick={item.onClick}
          >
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
  denied.clear();
  stubLayoutApis();
  answerTableFlag('off');
  commit.mockClear();
  push.mockClear();
  gate.current = 'on';
  opened.length = 0;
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

it('offers Open Incident on a failed profile that has one, the built-in one included, and on no other', async () => {
  const withIncidents = rows.map(({ key, ...fields }) => ({ ...fields, key, incidentId: `insight-${key}` }));
  act(() => root.render(<MachineProfileResults rows={withIncidents} loading={false} refresh={null} />));

  // The profile still verifying has an incident too, and no menu.
  expect(buttons('Open Incident')).toHaveLength(2);
  for (const button of buttons('Open Incident')) await act(async () => button.click());
  expect(push.mock.calls).toEqual(
    ['built-in', 'p-2'].map(key => [routes.incidents.details(toGlobalId('Insight', `insight-${key}`))]),
  );
});

it('disables Retry Profile with the reason without Manage on Devices', () => {
  denied.add('DEVICES_MANAGE');
  act(() => root.render(<MachineProfileResults rows={rows} loading={false} refresh={null} />));
  const [retry] = buttons('Retry Profile');
  expect(retry?.disabled).toBe(true);
  expect(retry?.title).toBe('Needs DEVICES_MANAGE');
});

/** Each row's ↗, clicked: its name and the address it opened. */
function openLinks() {
  return [...container.querySelectorAll<HTMLButtonElement>('button[aria-label^="Open "]')].map(button => {
    act(() => button.click());
    return [button.getAttribute('aria-label'), opened.at(-1)];
  });
}

it('opens the built-in Disk encryption profile on its page, and every other profile on its own', () => {
  act(() => root.render(<MachineProfileResults rows={rows} loading={false} refresh={null} />));
  expect(openLinks()).toEqual([
    ['Open Disk encryption in a new tab', routes.monitoring.diskEncryption],
    ['Open Turn off Windows Spotlight in a new tab', routes.monitoring.profile('p-2')],
    ['Open Block writing to USB drives in a new tab', routes.monitoring.profile('p-3')],
  ]);
});

it('leaves the built-in row without a link while the Disk encryption page is off', () => {
  gate.current = 'off';
  act(() => root.render(<MachineProfileResults rows={rows} loading={false} refresh={null} />));
  expect(openLinks().map(([label]) => label)).toEqual([
    'Open Turn off Windows Spotlight in a new tab',
    'Open Block writing to USB drives in a new tab',
  ]);
});
