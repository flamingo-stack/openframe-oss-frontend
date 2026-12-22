/**
 * RBAC (CU-17tkuw6b73x): the dashboard has no area of its own, so each section is there only for a person with View on
 * the area it sums up. A section left out reads nothing and holds nothing back (`RevealTogether`); while `/me` is read
 * every section draws its loading form and reads nothing. With none left the page says so.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RevealTogether } from '@/app/components/shared/reveal-together';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { OverviewSections } from './dashboard-content';

// The real permission gates over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
const app = vi.hoisted(() => ({ saas: true }));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => app.saas,
}));
vi.mock('@/app/(app)/onboarding/components/initial-setup-card', () => ({ InitialSetupCard: () => null }));
vi.mock('@/app/(app)/onboarding/hooks/use-initial-setup-active', () => ({ useInitialSetupActive: () => false }));
vi.mock('./mingo-intro-banner', () => ({ MingoIntroBanner: () => null }));

/** A live section, as the real ones do: it reports its read, and draws its loading form while the page holds. */
const live = vi.hoisted(() => async (part: string) => {
  const { useRevealHeld, useRevealPart } = await import('@/app/components/shared/reveal-together');
  return function Section() {
    useRevealPart(part, true);
    return <p>{useRevealHeld() ? `${part}, held` : part}</p>;
  };
});
vi.mock('./devices-overview', async () => ({
  DevicesOverviewSection: await live('devices'),
  DevicesOverview: () => <p>devices, no data</p>,
}));
vi.mock('./tickets-overview', async () => ({
  TicketsOverviewSection: await live('tickets'),
  TicketsOverview: () => <p>tickets, no data</p>,
}));
vi.mock('./customers-overview', async () => ({
  CustomersOverviewSection: await live('customers'),
  CustomersOverview: () => <p>customers, no data</p>,
}));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  person.me = everythingBut();
  useFeatureFlagsStore.setState({ flags: { roles: true }, isLoaded: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
});

function sectionsOf(me: TestPerson['me'], props: Parameters<typeof OverviewSections>[0] = {}) {
  person.me = me;
  act(() =>
    root.render(
      <RevealTogether>
        <OverviewSections {...props} />
      </RevealTogether>,
    ),
  );
  return [...container.querySelectorAll('p')].map(p => p.textContent);
}

const EMPTY = 'Nothing to show here';

describe('the dashboard sections by permission', () => {
  it.each([
    ['DEVICES_VIEW', ['tickets', 'customers']],
    ['TICKETS_VIEW', ['devices', 'customers']],
    ['CUSTOMERS_VIEW', ['devices', 'tickets']],
    ['SOFTWARE_VIEW', ['devices', 'tickets', 'customers']],
  ] as const)('without %s draws %j, shown at once', (view, sections) => {
    app.saas = true;
    expect(sectionsOf(everythingBut(view))).toEqual(sections);
    expect(container.textContent).not.toContain(EMPTY);
  });

  it('draws every section in its loading form, none of them live, while /me is read', () => {
    app.saas = true;
    expect(sectionsOf(null)).toEqual(['devices, no data', 'tickets, no data', 'customers, no data']);
    expect(container.textContent).not.toContain(EMPTY);
    expect(sectionsOf(everythingBut())).toEqual(['devices', 'tickets', 'customers']);
  });

  it('leaves the same sections out of the form the shell holds', () => {
    app.saas = true;
    expect(sectionsOf(everythingBut('CUSTOMERS_VIEW'), { live: false })).toEqual([
      'devices, no data',
      'tickets, no data',
    ]);
  });

  it('says there is nothing to show to a person with none of the areas', () => {
    app.saas = true;
    const me = everythingBut('DEVICES_VIEW', 'TICKETS_VIEW', 'CUSTOMERS_VIEW');
    sectionsOf(me);
    expect(container.textContent).toContain(EMPTY);
    // Mingo's home also has Incidents, which this person may see.
    sectionsOf(me, { incidents: <p>incidents</p> });
    expect(container.textContent).toContain('incidents');
    expect(container.textContent).not.toContain(EMPTY);
    // And this one may not: its section draws nothing by its own gate, whatever else the person holds.
    const noIncidents = everythingBut('DEVICES_VIEW', 'TICKETS_VIEW', 'CUSTOMERS_VIEW', 'INCIDENTS_VIEW');
    sectionsOf(noIncidents, { incidents: <i /> });
    expect(container.textContent).toContain(EMPTY);
    sectionsOf({ permissions: [] }, { incidents: null });
    expect(container.textContent).toContain(EMPTY);
  });

  it('does not count Tickets on a self-hosted tenant, which has no such section', () => {
    app.saas = false;
    sectionsOf(everythingBut('DEVICES_VIEW', 'CUSTOMERS_VIEW'));
    expect(container.textContent).toContain(EMPTY);
  });
});
