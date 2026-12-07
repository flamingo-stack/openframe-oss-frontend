import { describe, expect, it } from 'vitest';
import {
  MAC_OS_MDM_NOTICE,
  type MdmMenuSource,
  mdmCardStatus,
  mdmCommandsBlockedReason,
  mdmMenuItems,
  mdmNotice,
  mdmStatusMark,
} from './mdm-presentation';

const NAME = 'NW-LT-011';

describe('mdmStatusMark', () => {
  it('marks a lock and a wipe, sent or done, after the name', () => {
    expect(mdmStatusMark('LOCKED', NAME)).toEqual({
      icon: 'lock',
      tone: 'error',
      tooltip: 'Locked with BitLocker: waiting for the recovery key.',
    });
    expect(mdmStatusMark('LOCK_PENDING', NAME)).toEqual({
      icon: 'lock',
      tone: 'pending',
      tooltip: "Lock sent: NW-LT-011 locks the next time it's online.",
    });
    expect(mdmStatusMark('WIPE_PENDING', NAME)).toEqual({ icon: 'eraser', tone: 'pending', tooltip: null });
    expect(mdmStatusMark('WIPED', NAME)).toEqual({ icon: 'eraser', tone: 'grey', tooltip: null });
  });

  it.each(['ENROLLED', 'PENDING', 'LEAVING', 'REMOVED', 'NOT_SUPPORTED', 'OTHER_MDM'])('leaves %s unmarked', status => {
    expect(mdmStatusMark(status, NAME)).toBeNull();
  });

  it('leaves no status, and a status this build does not know, unmarked', () => {
    expect(mdmStatusMark(null, NAME)).toBeNull();
    expect(mdmStatusMark('SUSPENDED', NAME)).toBeNull();
    expect(mdmStatusMark('toString', NAME)).toBeNull();
  });
});

describe('mdmCardStatus', () => {
  it('reads Enrolled while a lock or wipe is only sent: the banner carries it', () => {
    expect(mdmCardStatus('ENROLLED')).toBe('Enrolled');
    expect(mdmCardStatus('LOCK_PENDING')).toBe('Enrolled');
    expect(mdmCardStatus('WIPE_PENDING')).toBe('Enrolled');
  });

  it('reads the lock and the wipe once done', () => {
    expect(mdmCardStatus('LOCKED')).toBe('Locked');
    expect(mdmCardStatus('WIPED')).toBe('Wiped');
  });

  it.each(['PENDING', 'NOT_SUPPORTED', 'OTHER_MDM', 'LEAVING', 'REMOVED'])('has no card for %s', status => {
    expect(mdmCardStatus(status)).toBeNull();
  });

  it('shows a status this build does not know as it comes', () => {
    expect(mdmCardStatus('SUSPENDED')).toBe('SUSPENDED');
  });
});

describe('mdmMenuItems', () => {
  const source = (overrides: Partial<MdmMenuSource>): MdmMenuSource => ({
    status: 'ENROLLED',
    notSupportedReason: null,
    actions: [],
    ...overrides,
  });

  it('offers Lock and Wipe in that order whatever order the actions come in, and nothing else', () => {
    const items = mdmMenuItems(
      source({
        actions: [
          { action: 'VIEW_RECOVERY_KEY', available: true },
          { action: 'WIPE', available: true },
          { action: 'REMOVE_FROM_MDM', available: true },
          { action: 'UNLOCK', available: false, unavailableReason: null },
          { action: 'LOCK', available: true },
          { action: 'ADD_TO_MDM', available: false, unavailableReason: 'NOT_IN_MDM' },
          { action: 'RESTART', available: true },
        ],
      }),
      NAME,
    );
    expect(items).toEqual([
      { action: 'LOCK', label: 'Lock Device', disabled: false, description: undefined },
      { action: 'WIPE', label: 'Wipe Device', disabled: false, description: undefined },
    ]);
  });

  it('has no MDM group where the actions are empty', () => {
    expect(mdmMenuItems(source({ status: null }), NAME)).toEqual([]);
  });

  it('greys Lock on a PC without BitLocker and leaves Wipe', () => {
    const items = mdmMenuItems(
      source({
        actions: [
          { action: 'LOCK', available: false, unavailableReason: 'NOT_ENCRYPTED' },
          { action: 'WIPE', available: true },
        ],
      }),
      NAME,
    );
    expect(items[0]).toMatchObject({
      disabled: true,
      description: "Lock needs BitLocker.\nThis device isn't encrypted yet.",
    });
    expect(items[1]).toMatchObject({ disabled: false, description: undefined });
  });

  it('puts How to Unlock in place of Lock on a locked PC, and Wipe cannot reach it', () => {
    const items = mdmMenuItems(
      source({
        status: 'LOCKED',
        actions: [
          { action: 'LOCK', available: false, unavailableReason: 'LOCKED' },
          { action: 'UNLOCK', available: true },
          { action: 'WIPE', available: false, unavailableReason: 'LOCKED' },
        ],
      }),
      NAME,
    );
    expect(items).toEqual([
      { action: 'UNLOCK', label: 'How to Unlock', disabled: false, description: undefined },
      { action: 'WIPE', label: 'Wipe Device', disabled: true, description: "Commands can't reach a locked device." },
    ]);
  });

  it('reads a pending action by what is pending and which item it greys', () => {
    const lockPending = mdmMenuItems(
      source({
        status: 'LOCK_PENDING',
        actions: [
          { action: 'LOCK', available: false, unavailableReason: 'ACTION_PENDING' },
          { action: 'WIPE', available: true },
        ],
      }),
      NAME,
    );
    expect(lockPending.map(item => item.description)).toEqual([
      "Already sent. NW-LT-011 locks when it's online.",
      undefined,
    ]);

    const wipePending = mdmMenuItems(
      source({
        status: 'WIPE_PENDING',
        actions: [
          { action: 'LOCK', available: false, unavailableReason: 'ACTION_PENDING' },
          { action: 'WIPE', available: false, unavailableReason: 'ACTION_PENDING' },
        ],
      }),
      NAME,
    );
    expect(wipePending.map(item => item.description)).toEqual([
      'NW-LT-011 is about to be wiped.',
      'Already sent. It resets at its next check-in.',
    ]);
  });

  it('greys a wiped PC with the reason', () => {
    const items = mdmMenuItems(
      source({
        status: 'WIPED',
        actions: [
          { action: 'LOCK', available: false, unavailableReason: 'WIPED' },
          { action: 'WIPE', available: false, unavailableReason: 'WIPED' },
        ],
      }),
      NAME,
    );
    expect(items.map(item => item.description)).toEqual(["Can't reach a wiped device.", "Can't reach a wiped device."]);
  });

  it('says Windows Server whatever the reason the backend gives', () => {
    const items = mdmMenuItems(
      source({
        status: 'NOT_SUPPORTED',
        notSupportedReason: 'WINDOWS_SERVER',
        actions: [
          { action: 'LOCK', available: false, unavailableReason: 'NOT_IN_MDM' },
          { action: 'WIPE', available: false, unavailableReason: null },
        ],
      }),
      NAME,
    );
    expect(items.map(item => item.description)).toEqual([
      'Not available on Windows Server.',
      'Not available on Windows Server.',
    ]);
  });

  it('greys with no reason where the design draws none', () => {
    const items = mdmMenuItems(
      source({
        status: 'NOT_SUPPORTED',
        notSupportedReason: 'WINDOWS_HOME',
        actions: [
          { action: 'LOCK', available: false, unavailableReason: 'NOT_IN_MDM' },
          { action: 'WIPE', available: false, unavailableReason: 'SOMETHING_NEW' },
        ],
      }),
      NAME,
    );
    expect(items).toEqual([
      { action: 'LOCK', label: 'Lock Device', disabled: true, description: undefined },
      { action: 'WIPE', label: 'Wipe Device', disabled: true, description: undefined },
    ]);
  });
});

describe('mdmCommandsBlockedReason', () => {
  it('blocks the agent commands on a locked or wiped PC', () => {
    expect(mdmCommandsBlockedReason('LOCKED')).toBe("Commands can't reach a locked device.");
    expect(mdmCommandsBlockedReason('WIPED')).toBe("Can't reach a wiped device.");
  });

  it.each(['ENROLLED', 'LOCK_PENDING', 'WIPE_PENDING', null])('leaves them alone for %s', status => {
    expect(mdmCommandsBlockedReason(status)).toBeNull();
  });
});

describe('mdmNotice', () => {
  const notice = (status: string, notSupportedReason: string | null = null, otherMdmName: string | null = null) =>
    mdmNotice({ status, notSupportedReason, otherMdmName });

  it('explains each not-supported reason', () => {
    expect(notice('NOT_SUPPORTED', 'WINDOWS_HOME')).toEqual({
      title: "Windows Home can't enroll in MDM",
      body: 'Profiles, disk encryption, Lock and Wipe need Windows Pro, Enterprise or Education.',
    });
    expect(notice('NOT_SUPPORTED', 'WINDOWS_SERVER')).toEqual({
      title: "Windows Server can't enroll in MDM",
      body: "Profiles, disk encryption, Lock and Wipe aren't available.",
    });
    expect(notice('NOT_SUPPORTED', 'WINDOWS_IOT')).toBeNull();
  });

  it('names the other MDM', () => {
    expect(notice('OTHER_MDM', null, 'Microsoft Intune')).toEqual({
      title: 'Another MDM manages this device',
      body: "Microsoft Intune manages this device, so OpenFrame doesn't enroll it: profiles, Lock and Wipe aren't available.",
    });
    expect(notice('OTHER_MDM')?.body).toMatch(/^Another MDM manages this device, so/);
  });

  it('has none for a PC in MDM', () => {
    expect(notice('ENROLLED')).toBeNull();
    expect(notice('LOCKED')).toBeNull();
  });

  it('has the Mac its own', () => {
    expect(MAC_OS_MDM_NOTICE.title).toBe("macOS can't enroll in MDM yet");
  });
});
