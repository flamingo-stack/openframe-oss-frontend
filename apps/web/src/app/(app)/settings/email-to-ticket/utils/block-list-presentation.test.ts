import { describe, expect, it } from 'vitest';
import { partialBlockListSaveToast } from './block-list-presentation';

describe('partialBlockListSaveToast', () => {
  it('names what was saved and what needs fixing (QA Q6)', () => {
    expect(partialBlockListSaveToast(['a.com'], ['bad'])).toEqual({
      title: 'Mailbox saved in part',
      description: 'Added to the Block list: a.com. Not added: bad. Fix the marked row and save again.',
    });
  });

  it('leaves out the added part when nothing was added, and counts long lists', () => {
    expect(partialBlockListSaveToast([], ['a', 'b', 'c', 'd', 'e']).description).toBe(
      'Not added: a, b, c and 2 more. Fix the marked rows and save again.',
    );
  });
});
