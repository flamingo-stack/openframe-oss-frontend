/**
 * A script or schedule page whose read failed must not keep that failure when its address moves to another record
 * without a reload (browser Back or Forward, a push to another id): the boundary clears on its own and the new
 * record's view draws, with no Try Again (CU-17tkuw6fp20). The views are stubs that throw for the missing id.
 */

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const url = vi.hoisted(() => ({ search: '' }));

const stubView = vi.hoisted(
  () =>
    (name: string, prop: string, isDefault = false) =>
    async (importOriginal: () => Promise<Record<string, unknown>>) => {
      function View(props: Record<string, string>) {
        if (props[prop] === 'missing') throw new Error('no such record');
        return <p>{`${name} ${props[prop]}`}</p>;
      }
      return { ...(await importOriginal()), [isDefault ? 'default' : name]: View };
    },
);

// Vitest runs no Relay Babel transform, and the views' modules declare `graphql` tags at module scope.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
}));

vi.mock('next/navigation', () => ({
  notFound: vi.fn(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/scripts',
  useSearchParams: () => new URLSearchParams(url.search),
}));

vi.mock('./script/components/run-script-view', stubView('RunScriptView', 'scriptId', true));
vi.mock('./script/components/script-details-view', stubView('ScriptDetailsView', 'scriptId'));
vi.mock('./schedule/components/schedule-devices-view', stubView('ScheduleDevicesView', 'scheduleId'));
vi.mock('./schedule/components/schedule-details-view', stubView('ScheduleDetailsView', 'scheduleId'));
vi.mock('./schedule/components/schedule-run-details-view', stubView('ScheduleRunDetailsView', 'runId'));

import ScriptDetailsPage from './details/page';
import RunScriptPage from './details/run/page';
import ScheduleDetailsPage from './schedules/details/page';
import ScheduleDevicesPage from './schedules/devices/page';
import ScheduleRunDetailsPage from './schedules/run/page';

let container: HTMLDivElement;
let root: Root;

function render(Page: () => ReactNode, id: string) {
  url.search = `?id=${id}`;
  act(() => {
    root.render(<Page />);
  });
  return container.textContent ?? '';
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
});

describe.each([
  ['Run Script', RunScriptPage, 'RunScriptView', "Couldn't load this script."],
  ['Script details', ScriptDetailsPage, 'ScriptDetailsView', "Couldn't load this script."],
  ['Schedule Devices', ScheduleDevicesPage, 'ScheduleDevicesView', "Couldn't load this schedule."],
  ['Schedule details', ScheduleDetailsPage, 'ScheduleDetailsView', "Couldn't load this schedule."],
  ['Schedule run', ScheduleRunDetailsPage, 'ScheduleRunDetailsView', "Couldn't load this schedule run."],
] as const)('%s', (_name, Page, view, failure) => {
  it('shows the failure for an id that names no record', () => {
    expect(render(Page, 'missing')).toContain(failure);
  });

  it("draws the real record's view when the address moves back to it", () => {
    render(Page, 'real');
    expect(render(Page, 'missing')).toContain(failure);

    const back = render(Page, 'real');

    expect(back).toContain(`${view} real`);
    expect(back).not.toContain(failure);
  });
});
