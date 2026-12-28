import { describe, expect, it } from 'vitest';
import { tabRowsHaveMenu } from './incident-groups-tab-views';

describe('tabRowsHaveMenu: whether the loading rows of a tab hold a place for the "…"', () => {
  it('is true where a listed incident can still change status', () => {
    expect(tabRowsHaveMenu('current')).toBe(true);
    expect(tabRowsHaveMenu('snoozed')).toBe(true);
  });

  it('is false on the resolved tab, whose rows have no menu', () => {
    expect(tabRowsHaveMenu('archived')).toBe(false);
  });
});
