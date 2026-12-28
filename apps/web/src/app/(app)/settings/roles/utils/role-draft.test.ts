/**
 * The edits of a role (CU-17tkuw6b73y): only what was changed is kept, over the role as last read, so another person's
 * save under them is neither lost nor undone; and what Save then sends.
 */

import { describe, expect, it } from 'vitest';
import { changesOf, hasChanges, levelEdits, newDraft, updateInput, withEdits } from './role-draft';
import { customRecord, roleRecord } from './role-record.fixtures';

const night = customRecord();
const draft = { ...newDraft(night), levels: { DEVICES: 'MANAGE', BILLING: 'VIEW' } } as const;

describe('the edits over the role', () => {
  it('begin on the version that was read, and change nothing', () => {
    expect(newDraft(night)).toEqual({ roleId: 'r-night', roleName: 'Night shift', version: 3, levels: {} });
    expect(withEdits(night, newDraft(night))).toEqual({
      name: night.name,
      description: night.description,
      levels: night.levels,
    });
    expect(hasChanges(changesOf(night, newDraft(night)))).toBe(false);
  });

  it('are only the levels that differ from the role', () => {
    expect(levelEdits(night, { ...night.levels, DEVICES: 'MANAGE' })).toEqual({ DEVICES: 'MANAGE' });
    expect(levelEdits(night, night.levels)).toEqual({});
  });

  it('read in the order of the role’s areas, the fields first', () => {
    const changes = changesOf(night, { ...draft, name: ' Weekend ', description: 'x' });
    expect([...changes.fields, ...changes.levels].map(({ words }) => words)).toEqual([
      'Name: Night shift → Weekend',
      'Description',
      'Devices: View → Manage',
      'Billing: None → View',
    ]);
  });

  it('a name with a space after it, or typed back, is no change; an emptied one is', () => {
    expect(hasChanges(changesOf(night, { ...newDraft(night), name: 'Night shift ' }))).toBe(false);
    expect(changesOf(night, { ...newDraft(night), name: ' ' }).fields[0].words).toBe('Name: Night shift → empty');
  });

  it('lie on top of what someone else saved meanwhile', () => {
    const theirs = customRecord({ version: 4, levels: { ...night.levels, TICKETS: 'NONE', BILLING: 'VIEW' } });
    expect(withEdits(theirs, draft).levels).toMatchObject({ DEVICES: 'MANAGE', TICKETS: 'NONE', BILLING: 'VIEW' });
    // Billing is what they saved too: no change any more.
    expect(changesOf(theirs, draft).levels.map(({ key }) => key)).toEqual(['DEVICES']);
  });
});

describe('what Save sends', () => {
  it('every area, the ones the editor does not draw as they were, and the version just read', () => {
    expect(updateInput(customRecord({ version: 4 }), draft)).toEqual({
      id: 'r-night',
      version: 4,
      name: null,
      description: null,
      levels: [
        { area: 'DEVICES', level: 'MANAGE' },
        { area: 'TICKETS', level: 'MANAGE' },
        { area: 'AUDIT_LOG', level: 'VIEW' },
        { area: 'BILLING', level: 'VIEW' },
      ],
    });
  });

  it('a changed name and description trimmed; an emptied description clears it', () => {
    expect(updateInput(night, { ...draft, name: ' Weekend ', description: '  ' })).toMatchObject({
      name: 'Weekend',
      description: '',
    });
  });

  it('never a name or a description of a built-in role', () => {
    const technician = roleRecord();
    expect(updateInput(technician, { ...newDraft(technician), name: 'Mine', description: '' })).toMatchObject({
      name: null,
      description: null,
      version: null,
    });
  });
});
