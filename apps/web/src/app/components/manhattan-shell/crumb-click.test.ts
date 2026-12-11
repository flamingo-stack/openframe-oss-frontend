import { describe, expect, it } from 'vitest';
import { stepsBackToCrumb } from './crumb-click';

const BASE = 'https://tenant.example/';
const at = (...paths: string[]) => paths.map(path => ({ url: new URL(path, BASE).href }));

/** A header crumb goes back only to its own page, right behind this one (CU-17tkuw6dnq7). */
describe('stepsBackToCrumb', () => {
  it('goes back one entry to the list behind, whatever its filters', () => {
    const entries = at('/devices/?search=hp&page=2', '/devices/details/?id=1');
    expect(stepsBackToCrumb('/devices', entries, 1, BASE)).toBe(1);
  });

  it("skips the entries this page added for itself (a paged table's pages)", () => {
    const entries = at(
      '/devices/',
      '/devices/details/?id=1',
      '/devices/details/?id=1&page=2',
      '/devices/details/?id=1&page=3',
    );
    expect(stepsBackToCrumb('/devices', entries, 3, BASE)).toBe(3);
  });

  it('opens the link when the user came from elsewhere: ticket → device, "Devices"', () => {
    const entries = at('/devices/', '/tickets/dialog/?id=7', '/devices/details/?id=1');
    expect(stepsBackToCrumb('/devices', entries, 2, BASE)).toBeNull();
  });

  it("matches the crumb's own params: another tab is another page", () => {
    expect(
      stepsBackToCrumb('/monitoring?tab=policies', at('/monitoring/?tab=queries', '/monitoring/policy/?id=1'), 1, BASE),
    ).toBeNull();
    expect(
      stepsBackToCrumb(
        '/monitoring?tab=policies',
        at('/monitoring/?tab=policies&search=disk', '/monitoring/policy/?id=1'),
        1,
        BASE,
      ),
    ).toBe(1);
  });

  it('goes back to a middle level: the device behind its remote shell', () => {
    const entries = at('/devices/', '/devices/details/?id=1&tab=hardware', '/devices/details/remote-shell/?id=1');
    expect(stepsBackToCrumb('/devices/details?id=1', entries, 2, BASE)).toBe(1);
    // Another device behind is not this crumb's.
    expect(stepsBackToCrumb('/devices/details?id=2', entries, 2, BASE)).toBeNull();
  });

  it('opens the link with nothing behind, or an entry it cannot read', () => {
    expect(stepsBackToCrumb('/devices', at('/devices/details/?id=1'), 0, BASE)).toBeNull();
    expect(stepsBackToCrumb('/devices', [{ url: null }, ...at('/devices/details/?id=1')], 1, BASE)).toBeNull();
    expect(
      stepsBackToCrumb(
        '/devices',
        [{ url: 'https://elsewhere.example/devices' }, ...at('/devices/details/?id=1')],
        1,
        BASE,
      ),
    ).toBeNull();
  });
});
