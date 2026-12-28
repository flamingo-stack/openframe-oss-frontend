import { describe, expect, it } from 'vitest';
import { copyName, descriptionProblem, nameProblem } from './role-fields';

describe('a role’s name', () => {
  it('is needed, up to 60 characters without the spaces around it', () => {
    expect(nameProblem('  ', [])).toBe('Name the role');
    expect(nameProblem(` ${'a'.repeat(60)} `, [])).toBeUndefined();
    expect(nameProblem('a'.repeat(61), [])).toBe('Use up to 60 characters');
  });

  it('is one no other role has, as the backend compares them', () => {
    expect(nameProblem(' night SHIFT ', ['Technician', 'Night shift'])).toBe('Another role has this name');
    expect(nameProblem('Night shift 2', ['Night shift'])).toBeUndefined();
  });
});

describe('a role’s description', () => {
  it('may be empty, up to 500 characters', () => {
    expect(descriptionProblem('')).toBeUndefined();
    expect(descriptionProblem(` ${'a'.repeat(500)} `)).toBeUndefined();
    expect(descriptionProblem('a'.repeat(501))).toBe('Use up to 500 characters');
  });
});

describe('the name of a copy', () => {
  it('is the next one free', () => {
    expect(copyName('Technician', ['Technician'])).toBe('Technician copy');
    expect(copyName('Technician', ['technician COPY', 'Technician copy 2'])).toBe('Technician copy 3');
  });

  it('fits the limit', () => {
    const name = copyName('a'.repeat(60), []);
    expect(name).toBe(`${'a'.repeat(55)} copy`);
    expect(nameProblem(name, [])).toBeUndefined();
  });
});
