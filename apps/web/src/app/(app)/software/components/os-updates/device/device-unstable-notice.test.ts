import { describe, expect, it, vi } from 'vitest';
import { unstableUpdate } from './device-unstable-notice';

// vitest has no Relay transform: the module's graphql tag would throw on import (vi.mock is hoisted above it).
vi.mock('react-relay', () => ({ graphql: () => null, useFragment: (_f: unknown, ref: unknown) => ref }));

function row(identifier: string, installedAt: string, status: string, score: number | null) {
  return {
    identifier,
    title: identifier,
    kbArticleIds: [],
    osUpdate: null,
    stability: { installedAt, installedTogether: [], status, score, reasons: [] },
  } as unknown as Parameters<typeof unstableUpdate>[0][number];
}

describe('unstableUpdate', () => {
  it("is the lowest-scored update of the device's latest install go when it is under 7", () => {
    const rows = [
      row('a', '2026-11-18T10:00:00Z', 'PRELIMINARY', 2.4),
      row('b', '2026-11-18T10:00:00Z', 'PRELIMINARY', 6.5),
      row('c', '2026-11-10T10:00:00Z', 'FINAL', 9.9),
    ];
    expect(unstableUpdate(rows)?.identifier).toBe('a');
  });

  it('is none when the latest go holds up, however an older one scored', () => {
    const rows = [row('a', '2026-11-18T10:00:00Z', 'FINAL', 9.7), row('b', '2026-11-10T10:00:00Z', 'FINAL', 2.1)];
    expect(unstableUpdate(rows)).toBeNull();
  });

  it('is none while the latest go is still collecting', () => {
    expect(unstableUpdate([row('a', '2026-11-18T10:00:00Z', 'COLLECTING', null)])).toBeNull();
  });
});
