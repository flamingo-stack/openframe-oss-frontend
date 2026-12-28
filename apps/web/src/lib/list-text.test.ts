import { expect, it } from 'vitest';
import { listText } from './list-text';

it.each([
  [[], ''],
  [['A'], 'A'],
  [['A', 'B'], 'A and B'],
  [['A', 'B', 'C'], 'A, B and C'],
])('%j reads "%s"', (items, words) => {
  expect(listText(items)).toBe(words);
});
