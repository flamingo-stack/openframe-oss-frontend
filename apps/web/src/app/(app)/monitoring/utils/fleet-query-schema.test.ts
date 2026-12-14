import { describe, expect, it } from 'vitest';
import { fleetQuerySchema, hasFleetQuery } from './fleet-query-schema';

describe('hasFleetQuery', () => {
  it('is false for a missing, empty or whitespace-only query', () => {
    expect(hasFleetQuery(undefined)).toBe(false);
    expect(hasFleetQuery(null)).toBe(false);
    expect(hasFleetQuery('')).toBe(false);
    expect(hasFleetQuery(' \n\t ')).toBe(false);
  });

  it('is true once there is SQL', () => {
    expect(hasFleetQuery('SELECT 1;')).toBe(true);
  });
});

describe('fleetQuerySchema', () => {
  it('rejects a blank query with the default message', () => {
    const result = fleetQuerySchema().safeParse('   ');
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Query is required');
  });

  it('rejects a blank query with the caller message', () => {
    const result = fleetQuerySchema('Please enter a query').safeParse('');
    expect(result.error?.issues[0]?.message).toBe('Please enter a query');
  });

  it('keeps the SQL as typed, surrounding whitespace included', () => {
    const sql = '  SELECT 1 FROM os_version;\n';
    expect(fleetQuerySchema().parse(sql)).toBe(sql);
  });
});
