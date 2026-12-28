import { describe, expect, it } from 'vitest';
import { createInput, firstSource, START_FROM_NOTHING } from './new-role';
import { customRecord, roleRecord } from './role-record.fixtures';

const technician = roleRecord();
const night = customRecord();

describe('what a new role starts from', () => {
  it('Technician when it may be given, else nothing; a copy from its role', () => {
    expect(firstSource([night, technician], null)).toBe('TECHNICIAN');
    expect(firstSource([night], null)).toBe(START_FROM_NOTHING);
    expect(firstSource([night, technician], night)).toBe('r-night');
  });
});

describe('what Create sends', () => {
  const values = { name: ' Weekend crew ', description: ' ' };

  it('a built-in role’s levels, with that role as the template', () => {
    expect(createInput(values, technician, ['AUDIT_LOG'])).toEqual({
      name: 'Weekend crew',
      description: null,
      template: 'TECHNICIAN',
      levels: [
        { area: 'DEVICES', level: 'MANAGE' },
        { area: 'TICKETS', level: 'MANAGE' },
        { area: 'BILLING', level: 'NONE' },
      ],
    });
  });

  it('a custom role’s own template, and never a level the editor does not show', () => {
    const { template, levels } = createInput(values, night, ['AUDIT_LOG']);
    expect(template).toBe('TECHNICIAN');
    expect(levels.map(({ area }) => area)).not.toContain('AUDIT_LOG');
    expect(createInput(values, customRecord({ template: null }), []).template).toBeNull();
  });

  it('nothing: no levels, no template', () => {
    expect(createInput({ name: 'A', description: 'b' }, null, [])).toEqual({
      name: 'A',
      description: 'b',
      template: null,
      levels: [],
    });
  });
});
