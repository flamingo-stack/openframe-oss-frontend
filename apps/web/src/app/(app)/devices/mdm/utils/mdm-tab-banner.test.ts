import { describe, expect, it } from 'vitest';
import type { Instant } from '@/lib/graphql-scalars';
import { enrollmentFailedNotice, type MdmBannerSource, mdmTabBanner } from './mdm-tab-banner';

const at = (value: string) => value as Instant;
const kai = { firstName: 'Kai', lastName: 'Novak', email: 'kai@example.com' };

const lock = (overrides: Partial<NonNullable<MdmBannerSource['lock']>> = {}): MdmBannerSource['lock'] => ({
  state: 'LOCK_PENDING',
  requestedAt: at('requested'),
  lockedAt: null,
  failedAt: null,
  error: null,
  requestedBy: kai,
  ...overrides,
});

const wipe = (overrides: Partial<NonNullable<MdmBannerSource['wipe']>> = {}): MdmBannerSource['wipe'] => ({
  state: 'WIPE_PENDING',
  requestedAt: at('requested'),
  wipedAt: null,
  failedAt: null,
  error: null,
  requestedBy: kai,
  ...overrides,
});

const source = (overrides: Partial<MdmBannerSource>): MdmBannerSource => ({
  status: 'ENROLLED',
  enrollmentError: null,
  available: new Set(['LOCK', 'UNLOCK', 'WIPE']),
  lock: null,
  wipe: null,
  ...overrides,
});

const context = { deviceName: 'NW-LT-011', canDelete: true, formatTime: (value: Instant) => `<${value}>` };

describe('mdmTabBanner', () => {
  it('says nothing for an enrolled PC with no lock or wipe', () => {
    expect(mdmTabBanner(source({}), context)).toBeNull();
  });

  it.each([
    [
      'a lock on its way',
      source({ status: 'LOCK_PENDING', lock: lock() }),
      {
        variant: 'neutral',
        title: 'Lock sent · <requested> by Kai Novak',
        description: "NW-LT-011 is offline. It locks with BitLocker the next time it's online.",
        action: null,
      },
    ],
    [
      'a lock in force, with How to Unlock',
      source({ status: 'LOCKED', lock: lock({ state: 'LOCKED', lockedAt: at('locked') }) }),
      {
        variant: 'warning',
        title: 'Locked · <locked> by Kai Novak',
        description: "Commands can't reach NW-LT-011 until someone types its BitLocker recovery key.",
        action: { kind: 'UNLOCK', label: 'How to Unlock' },
      },
    ],
    [
      'a wipe on its way',
      source({ status: 'WIPE_PENDING', wipe: wipe() }),
      {
        variant: 'neutral',
        title: 'Wipe sent · <requested> by Kai Novak',
        description:
          "NW-LT-011 resets to factory settings at its next check-in. After that, OpenFrame can't reach it. If it loses power, the reset starts again.",
        action: null,
      },
    ],
    [
      'a wiped PC, with Delete Device',
      source({ status: 'WIPED', wipe: wipe({ state: 'WIPED', wipedAt: at('wiped') }) }),
      {
        variant: 'neutral',
        title: 'Wiped · <wiped> by Kai Novak',
        description: "The device accepted the wipe and reset itself. OpenFrame can't reach it anymore.",
        action: { kind: 'DELETE', label: 'Delete Device' },
      },
    ],
    [
      'a refused wipe, with Try Again',
      source({ wipe: wipe({ state: 'FAILED', failedAt: at('failed') }) }),
      {
        variant: 'error',
        title: 'Wipe failed · <failed>',
        description: "NW-LT-011 wasn't reset and still has its data.",
        action: { kind: 'WIPE', label: 'Try Again' },
      },
    ],
    [
      'a refused lock, with Try Again',
      source({ lock: lock({ state: 'LOCK_FAILED', failedAt: at('failed') }) }),
      {
        variant: 'error',
        title: 'Lock failed · <failed>',
        description: "NW-LT-011 wasn't locked.",
        action: { kind: 'LOCK', label: 'Try Again' },
      },
    ],
  ])('draws %s', (_case, mdm, banner) => {
    expect(mdmTabBanner(mdm, context)).toEqual(banner);
  });

  it('adds the reason the PC gave to a refusal, closing it as a sentence', () => {
    expect(
      mdmTabBanner(source({ wipe: wipe({ state: 'FAILED', failedAt: at('f'), error: 'Device is busy' }) }), context)
        ?.description,
    ).toBe("NW-LT-011 wasn't reset and still has its data. Device is busy.");
    expect(
      mdmTabBanner(
        source({ lock: lock({ state: 'LOCK_FAILED', failedAt: at('f'), error: ' TPM not ready! ' }) }),
        context,
      )?.description,
    ).toBe("NW-LT-011 wasn't locked. TPM not ready!");
  });

  it('leaves out a time or a technician the backend does not have, and names one by email without a name', () => {
    expect(
      mdmTabBanner(source({ status: 'LOCKED', lock: lock({ state: 'LOCKED', requestedBy: null }) }), context)?.title,
    ).toBe('Locked');
    expect(mdmTabBanner(source({ status: 'WIPED', wipe: null }), context)?.title).toBe('Wiped');
    expect(
      mdmTabBanner(
        source({
          status: 'LOCK_PENDING',
          lock: lock({ requestedBy: { firstName: null, lastName: null, email: 'ops@x.io' } }),
        }),
        context,
      )?.title,
    ).toBe('Lock sent · <requested> by ops@x.io');
  });

  it('offers a button only where the backend says the action can run', () => {
    const locked = source({ status: 'LOCKED', lock: lock({ state: 'LOCKED' }), available: new Set(['WIPE']) });
    expect(mdmTabBanner(locked, context)?.action).toBeNull();
    const failedWipe = source({ wipe: wipe({ state: 'FAILED' }), available: new Set(['LOCK']) });
    expect(mdmTabBanner(failedWipe, context)?.action).toBeNull();
    const wiped = source({ status: 'WIPED', wipe: wipe({ state: 'WIPED' }) });
    expect(mdmTabBanner(wiped, { ...context, canDelete: false })?.action).toBeNull();
  });

  it('reads a sent or done lock or wipe from the status before a refused one', () => {
    const refusedWipe = wipe({ state: 'FAILED', failedAt: at('failed') });
    expect(mdmTabBanner(source({ status: 'LOCK_PENDING', lock: lock(), wipe: refusedWipe }), context)?.title).toBe(
      'Lock sent · <requested> by Kai Novak',
    );
    const refusedLock = lock({ state: 'LOCK_FAILED', failedAt: at('lock-failed') });
    expect(mdmTabBanner(source({ lock: refusedLock, wipe: refusedWipe }), context)?.title).toBe(
      'Wipe failed · <failed>',
    );
  });
});

describe('enrollmentFailedNotice', () => {
  it("says why the PC couldn't enroll, in the words Windows gave", () => {
    expect(enrollmentFailedNotice('NW-LT-024', "it's already managed by another MDM.")).toEqual({
      title: 'MDM enrollment failed',
      body: "NW-LT-024 couldn't enroll: it's already managed by another MDM. Profiles, disk encryption, Lock and Wipe aren't available.",
    });
  });

  it('keeps the sentence whole without a reason', () => {
    expect(enrollmentFailedNotice('NW-LT-024', '  ').body).toBe(
      "NW-LT-024 couldn't enroll. Profiles, disk encryption, Lock and Wipe aren't available.",
    );
  });
});
