import { describe, expect, it } from 'vitest';
import { brandingFormSchema, cleanProductName } from './branding-form';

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

  it.each([
    ['zero-width spaces', '\u200b\u200b\u200b'],
    ['no-break spaces', '\u00a0\u00a0\u00a0'],
    ['control characters', '\u0000\u0007\u001b'],
    ['Braille blanks and Hangul fillers', '\u2800\u3164\u115f\u1160\uffa0'],
    ['a mix of them, over the length limit', ' \u200b\u2060\ufeff'.repeat(20)],
  ])('is empty when it is only %s', (_, name) => {
    expect(parse(name).data?.productName).toBe('');
  });

  it('keeps the invisible characters of a name that can be seen', () => {
    const family = '\u{1F468}\u200d\u{1F469}\u200d\u{1F467}';
    expect(cleanProductName(` ${family} `)).toBe(family);
    expect(cleanProductName('\u200bAcme')).toBe('\u200bAcme');
    expect(parse('a\u200b').success).toBe(false);
  });
});
