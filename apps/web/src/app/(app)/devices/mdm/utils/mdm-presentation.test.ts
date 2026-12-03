import { describe, expect, it } from 'vitest';
import {
  MdmDisplay,
  diskEncryptionTag,
  mdmActionLabel,
  mdmEventLabel,
  mdmProfileStatusTag,
  mdmStateLabel,
} from './mdm-presentation';

describe('mdmStateLabel', () => {
  it('reads an enrolled PC as Enrolled, never Managed, in plain text', () => {
    expect(mdmStateLabel(MdmDisplay.MANAGED)).toEqual({ label: 'Enrolled', variant: null });
  });

  it('draws the states that need someone as tags, the settled ones as text', () => {
    expect(mdmStateLabel(MdmDisplay.PENDING)).toEqual({ label: 'Pending', variant: 'warning' });
    expect(mdmStateLabel(MdmDisplay.LOCKED)).toEqual({ label: 'Locked', variant: 'error' });
    expect(mdmStateLabel(MdmDisplay.WIPE_PENDING)).toEqual({ label: 'Wipe pending', variant: 'warning' });
    expect(mdmStateLabel(MdmDisplay.REMOVED)?.variant).toBeNull();
    expect(mdmStateLabel(MdmDisplay.NOT_SUPPORTED)?.variant).toBeNull();
  });

  it('says Not supported for a Mac, as for Windows Home and Server', () => {
    expect(mdmStateLabel(MdmDisplay.APPLE_LATER)).toEqual(mdmStateLabel(MdmDisplay.NOT_SUPPORTED));
  });

  it('says a Windows PC whose MDM state did not load has no data, not that MDM is off', () => {
    expect(mdmStateLabel(MdmDisplay.UNAVAILABLE)).toEqual({ label: 'MDM data unavailable', variant: null });
  });

  it('shows nothing for the states with no design', () => {
    expect(mdmStateLabel(MdmDisplay.NOT_IN_SCOPE)).toBeNull();
    expect(mdmStateLabel(MdmDisplay.UNENROLLED)).toBeNull();
  });

  it('draws a value this build does not know as a grey tag with the value', () => {
    expect(mdmStateLabel('SUSPENDED')).toEqual({ label: 'SUSPENDED', variant: 'grey' });
    expect(mdmStateLabel('toString')).toEqual({ label: 'toString', variant: 'grey' });
  });
});

describe('the tags and labels beside it', () => {
  it('reads each table, and a value this build does not know as it comes', () => {
    expect(diskEncryptionTag('NOT_MANAGED')).toEqual({ label: 'Not in MDM', variant: 'grey' });
    expect(diskEncryptionTag('PAUSED')).toEqual({ label: 'PAUSED', variant: 'grey' });
    expect(mdmProfileStatusTag('FAILED')).toEqual({ label: 'Failed', variant: 'error' });
    expect(mdmProfileStatusTag('SKIPPED')).toEqual({ label: 'SKIPPED', variant: 'grey' });
    expect(mdmEventLabel('ADDED_TO_MDM')).toBe('Added back to MDM');
    expect(mdmEventLabel('RENAMED')).toBe('RENAMED');
  });

  it('leaves out an action this build cannot run', () => {
    expect(mdmActionLabel('VIEW_RECOVERY_KEY')).toBe('Show Recovery Key');
    expect(mdmActionLabel('RESTART')).toBeUndefined();
  });
});
