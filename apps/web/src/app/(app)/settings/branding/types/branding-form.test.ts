import { describe, expect, it } from 'vitest';
import { brandingFormSchema } from './branding-form';

const parse = (productName: string) => brandingFormSchema.safeParse({ productName, color: '#F357BB' });

describe('brandingFormSchema product name', () => {
  it.each([
    ['2 characters', 'ab', false],
    ['3 characters', 'abc', true],
    ['40 characters', 'a'.repeat(40), true],
    ['41 characters', 'a'.repeat(41), false],
    ['nothing, which is OpenFrame', '', true],
    ['2 characters between spaces', '  ab  ', false],
    ['characters Windows cannot put in a file name', 'A/B "Help" <IT>', true],
  ])('%s', (_, name, valid) => {
    expect(parse(name).success).toBe(valid);
  });

  it('is trimmed, so spaces alone clear it', () => {
    expect(parse('  Acme Assist ').data?.productName).toBe('Acme Assist');
    expect(parse('    ').data?.productName).toBe('');
  });
});
