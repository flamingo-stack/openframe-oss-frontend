import { describe, expect, it, vi } from 'vitest';
import type { mdmDisplayState_machine$key } from '@/__generated__/mdmDisplayState_machine.graphql';
import { type MdmDisplayFields, mdmDisplayState, mdmDisplayStateOf } from './mdm-display-state';
import { MdmDisplay } from './mdm-presentation';

// No Relay transform in vitest (the mock is hoisted above the imports): the fragment is a plain object and
// `readInlineData` hands the ref back.
vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: (_fragment: unknown, ref: unknown) => ref }));

type Mdm = NonNullable<MdmDisplayFields['mdm']>;

function windows(mdm: Partial<Mdm> | null): MdmDisplayFields {
  return { osType: 'WINDOWS', mdm: mdm && { state: 'MANAGED', lock: null, wipe: null, ...mdm } };
}

describe('mdmDisplayState', () => {
  it.each([
    ['MANAGED', MdmDisplay.MANAGED],
    ['PENDING', MdmDisplay.PENDING],
    ['LEAVING', MdmDisplay.LEAVING],
    ['REMOVED', MdmDisplay.REMOVED],
    ['NOT_IN_SCOPE', MdmDisplay.NOT_IN_SCOPE],
    ['NOT_SUPPORTED', MdmDisplay.NOT_SUPPORTED],
    ['OTHER_MDM', MdmDisplay.OTHER_MDM],
    ['UNENROLLED', MdmDisplay.UNENROLLED],
    ['WIPED', MdmDisplay.WIPED],
  ] as const)('a Windows PC with nothing in progress reads its state: %s', (state, display) => {
    expect(mdmDisplayState(windows({ state }))).toBe(display);
  });

  it.each([
    ['LOCK_PENDING', MdmDisplay.LOCK_PENDING],
    ['LOCKED', MdmDisplay.LOCKED],
    ['UNLOCK_PENDING', MdmDisplay.UNLOCK_PENDING],
  ] as const)('a lock reads in place of the state: %s', (lock, display) => {
    expect(mdmDisplayState(windows({ state: 'MANAGED', lock: { state: lock } }))).toBe(display);
    expect(mdmDisplayState(windows({ state: 'LEAVING', lock: { state: lock } }))).toBe(display);
  });

  it('a pending wipe reads before a lock', () => {
    expect(mdmDisplayState(windows({ wipe: { state: 'WIPE_PENDING' }, lock: { state: 'LOCKED' } }))).toBe(
      MdmDisplay.WIPE_PENDING,
    );
  });

  it('wiped reads before everything, and keys on the state, not on the wipe', () => {
    expect(mdmDisplayState(windows({ state: 'WIPED', wipe: { state: 'WIPED' }, lock: { state: 'LOCKED' } }))).toBe(
      MdmDisplay.WIPED,
    );
    expect(mdmDisplayState(windows({ state: 'WIPED', wipe: { state: 'WIPE_PENDING' } }))).toBe(MdmDisplay.WIPED);
    expect(mdmDisplayState(windows({ state: 'MANAGED', wipe: { state: 'WIPED' } }))).toBe(MdmDisplay.MANAGED);
  });

  it('a failed wipe has no tag of its own: the state, or the lock, reads', () => {
    expect(mdmDisplayState(windows({ state: 'MANAGED', wipe: { state: 'FAILED' } }))).toBe(MdmDisplay.MANAGED);
    expect(mdmDisplayState(windows({ wipe: { state: 'FAILED' }, lock: { state: 'LOCKED' } }))).toBe(MdmDisplay.LOCKED);
  });

  it('a Windows PC without `mdm` is unavailable, never not supported', () => {
    expect(mdmDisplayState(windows(null))).toBe(MdmDisplay.UNAVAILABLE);
    expect(mdmDisplayState({ osType: 'WINDOWS', mdm: undefined })).toBe(MdmDisplay.UNAVAILABLE);
  });

  it('every Mac waits for Apple MDM, whatever `mdm` holds', () => {
    expect(mdmDisplayState({ osType: 'MAC_OS', mdm: null })).toBe(MdmDisplay.APPLE_LATER);
    expect(mdmDisplayState({ osType: 'MAC_OS', mdm: { state: 'MANAGED', lock: null, wipe: null } })).toBe(
      MdmDisplay.APPLE_LATER,
    );
  });

  it('a phone, or a system this build does not know, has no MDM tag', () => {
    expect(mdmDisplayState({ osType: 'IOS', mdm: { state: 'MANAGED', lock: null, wipe: null } })).toBeNull();
    expect(mdmDisplayState({ osType: 'ANDROID', mdm: null })).toBeNull();
    expect(mdmDisplayState({ osType: 'LINUX' as MdmDisplayFields['osType'], mdm: null })).toBeNull();
  });

  it('passes on a state or a lock this build does not know, for the tag to draw as it comes', () => {
    expect(mdmDisplayState(windows({ state: 'SUSPENDED' as Mdm['state'] }))).toBe('SUSPENDED');
    expect(mdmDisplayState(windows({ lock: { state: 'LOCK_FAILED' as NonNullable<Mdm['lock']>['state'] } }))).toBe(
      'LOCK_FAILED',
    );
  });

  it('reads the fragment', () => {
    const ref = windows({ lock: { state: 'LOCKED' } }) as unknown as mdmDisplayState_machine$key;
    expect(mdmDisplayStateOf(ref)).toBe(MdmDisplay.LOCKED);
  });
});
