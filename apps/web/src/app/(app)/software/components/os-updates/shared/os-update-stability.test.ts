import { describe, expect, it } from 'vitest';
import {
  deviceStabilityValue,
  formatStabilityScore,
  stabilityReasonSentence,
  tenantStabilityValue,
} from './os-update-stability';

const tenant = {
  medianScore: 8.66,
  ratedDeviceCount: 28,
  collectingDeviceCount: 0,
  worseDeviceCount: 0,
  blueScreenDeviceCount: 0,
  problem: false,
};

describe('formatStabilityScore', () => {
  it('keeps one decimal and drops it from a whole score', () => {
    expect(formatStabilityScore(8.66)).toBe('8.7 / 10');
    expect(formatStabilityScore(10)).toBe('10 / 10');
    expect(formatStabilityScore(9.96)).toBe('10 / 10');
  });
});

describe('tenantStabilityValue', () => {
  it('is the median, unmarked while the devices hold up', () => {
    expect(tenantStabilityValue(tenant)).toEqual({ text: '8.7 / 10', warning: undefined });
  });

  it('marks a problem with the devices that got worse and the blue screens', () => {
    const value = tenantStabilityValue({ ...tenant, worseDeviceCount: 2, blueScreenDeviceCount: 1, problem: true });
    expect(value.warning).toBe('2 devices of 28 became unstable after it; 1 device had a blue screen');
  });

  it('says it is collecting before any device is rated, and nothing when none installed it', () => {
    expect(tenantStabilityValue({ ...tenant, medianScore: null, collectingDeviceCount: 1 })).toEqual({
      text: 'Collecting',
      muted: true,
    });
    expect(tenantStabilityValue({ ...tenant, medianScore: null })).toEqual({ text: null });
  });
});

describe('deviceStabilityValue', () => {
  it('marks a score under 7 with what lowered it', () => {
    const value = deviceStabilityValue({
      status: 'PRELIMINARY',
      score: 2.4,
      reasons: [{ type: 'APP_CRASHES' }, { type: 'BLUE_SCREEN' }],
    });
    expect(value).toEqual({ text: '2.4 / 10', warning: 'App crashes, blue screens' });
  });

  it('leaves 7 and up unmarked', () => {
    expect(deviceStabilityValue({ status: 'FINAL', score: 7, reasons: [] }).warning).toBeUndefined();
  });

  it('is a word while collecting and nothing when not rated or never installed', () => {
    expect(deviceStabilityValue({ status: 'COLLECTING', score: null, reasons: [] })).toEqual({
      text: 'Collecting',
      muted: true,
    });
    expect(deviceStabilityValue({ status: 'NOT_RATED', score: null, reasons: [] })).toEqual({ text: null });
    expect(deviceStabilityValue(null)).toEqual({ text: null });
  });
});

describe('stabilityReasonSentence', () => {
  it('names the programs and compares with the usual level', () => {
    expect(
      stabilityReasonSentence({ type: 'APP_CRASHES', afterInstall: 9, expected: 0, programs: ['DispatchPro'] }),
    ).toBe('DispatchPro crashed 9 times since this update, none in the same time before it.');
    expect(stabilityReasonSentence({ type: 'BLUE_SCREEN', afterInstall: 2, expected: 0.25, programs: [] })).toBe(
      '2 blue screens since this update, about 0.3 in the same time usually.',
    );
  });

  it('words a rollback without counts', () => {
    expect(stabilityReasonSentence({ type: 'ROLLED_BACK', afterInstall: null, expected: null, programs: [] })).toBe(
      'The update was uninstalled after the install.',
    );
  });
});
