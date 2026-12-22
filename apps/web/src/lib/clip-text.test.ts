import { describe, expect, it } from 'vitest';
import { clipText } from './clip-text';

describe('clipText', () => {
  it('keeps a text within the limit as it is', () => {
    expect(clipText('abc', 3)).toBe('abc');
    expect(clipText(`${'a'.repeat(198)}😀`, 200)).toBe(`${'a'.repeat(198)}😀`);
  });

  it('cuts a longer text at the limit', () => {
    expect(clipText('abcdef', 4)).toBe('abcd');
  });

  it('drops an emoji the limit falls inside, instead of keeping half of it', () => {
    const clipped = clipText(`${'a'.repeat(199)}😀`, 200);
    expect(clipped).toBe('a'.repeat(199));
    expect(clipped.length).toBeLessThanOrEqual(200);
  });

  it('keeps an emoji that ends exactly at the limit', () => {
    expect(clipText(`a😀b`, 3)).toBe('a😀');
  });
});
