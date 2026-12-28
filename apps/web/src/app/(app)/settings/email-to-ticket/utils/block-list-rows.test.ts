import { describe, expect, it } from 'vitest';
import {
  blockListDuplicates,
  blockListRowMessage,
  blockListRowOfField,
  blockListRowsOf,
  blockListRowsSchema,
  blockListValues,
  DUPLICATE_OF_ROW_MESSAGE,
  DUPLICATE_OF_STORED_MESSAGE,
  keepsStoredEntry,
  senderOf,
  SERVER_REFUSAL,
} from './block-list-rows';

describe('blockListValues', () => {
  it('sends each value without the spaces around it, blank rows dropped', () => {
    expect(blockListValues([{ value: ' a.com' }, { value: '  ' }, { value: 'x@b.com ' }])).toEqual([
      'a.com',
      'x@b.com',
    ]);
  });
});

describe('blockListRowOfField', () => {
  const rows = [{ value: 'a.com' }, { value: '' }, { value: 'b.com' }];

  it('finds the row of a refused value, counting the values sent', () => {
    expect(blockListRowOfField(rows, 'blockList.0')).toBe(0);
    expect(blockListRowOfField(rows, 'blockList.1')).toBe(2);
  });

  it('answers null for another field or an index past the list', () => {
    expect(blockListRowOfField(rows, 'defaultStatusId')).toBeNull();
    expect(blockListRowOfField(rows, 'blockList.5')).toBeNull();
    expect(blockListRowOfField(rows, null)).toBeNull();
  });
});

describe('blockListRowsOf', () => {
  it('opens one row per stored entry, pointing at it', () => {
    expect(blockListRowsOf([{ id: 'e1', value: 'a.com' }])).toEqual([
      { value: 'a.com', entry: { id: 'e1', value: 'a.com' } },
    ]);
  });
});

describe('senderOf', () => {
  it.each([
    [' Bob@A.com ', 'bob@a.com'],
    ['UI-Check.Example.com', 'ui-check.example.com'],
  ])('compares %j as %j', (typed, sender) => {
    expect(senderOf(typed)).toBe(sender);
  });
});

describe('blockListDuplicates', () => {
  const A = { id: 'e1', value: 'a.com' };
  const B = { id: 'e2', value: 'b.com' };

  it('marks the later of two rows that differ only in case and spaces (QA Q6)', () => {
    expect(blockListDuplicates([{ value: 'UI-Check.Example.com' }, { value: ' ui-check.example.com' }])).toEqual([
      { index: 1, message: DUPLICATE_OF_ROW_MESSAGE },
    ]);
  });

  it('says a row repeating a stored entry is already in the Block list', () => {
    expect(blockListDuplicates([{ value: 'a.com', entry: A }, { value: 'b.com' }, { value: 'A.com' }])).toEqual([
      { index: 2, message: DUPLICATE_OF_STORED_MESSAGE },
    ]);
  });

  it('says a row repeating an edited stored row is listed above, not in the Block list (QA 17tkuw6dfc6)', () => {
    expect(blockListDuplicates([{ value: 'c.com', entry: A }, { value: 'C.com' }])).toEqual([
      { index: 1, message: DUPLICATE_OF_ROW_MESSAGE },
    ]);
  });

  it('marks the edited row, not the kept entry below it, when an edit repeats a stored entry', () => {
    expect(
      blockListDuplicates([
        { value: 'b.com', entry: A },
        { value: 'b.com', entry: B },
      ]),
    ).toEqual([{ index: 0, message: DUPLICATE_OF_STORED_MESSAGE }]);
  });

  it('marks a new row above a kept entry it repeats, not the entry', () => {
    expect(blockListDuplicates([{ value: 'B.com' }, { value: 'b.com', entry: B }])).toEqual([
      { index: 0, message: DUPLICATE_OF_STORED_MESSAGE },
    ]);
  });

  it('keeps a stored row retyped in another letter case, and marks the new row repeating it (QA MINOR 9)', () => {
    expect(keepsStoredEntry({ value: ' A.Com ', entry: A })).toBe(true);
    expect(blockListDuplicates([{ value: 'A.Com', entry: A }, { value: 'a.com' }])).toEqual([
      { index: 1, message: DUPLICATE_OF_STORED_MESSAGE },
    ]);
  });

  it('ignores blank rows and distinct values', () => {
    expect(blockListDuplicates([{ value: '' }, { value: ' ' }, { value: 'a.com' }, { value: 'x@a.com' }])).toEqual([]);
  });

  it('stops the form schema on the duplicate row', () => {
    const parsed = blockListRowsSchema.safeParse([{ value: 'a.com' }, { value: 'A.COM' }]);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map(issue => [issue.path, issue.message])).toEqual([
      [[1, 'value'], DUPLICATE_OF_ROW_MESSAGE],
    ]);
  });
});

describe('blockListRowsSchema', () => {
  const issuesOf = (rows: unknown) =>
    blockListRowsSchema.safeParse(rows).error?.issues.map(issue => [issue.path, issue.message]) ?? [];

  it('never marks a stored row left unchanged', () => {
    expect(issuesOf([{ value: 'odd:value', entry: { id: 'e1', value: 'odd:value' } }])).toEqual([]);
  });
});

describe('blockListRowMessage', () => {
  it('keeps a refusal in the words of the duplicate check, where the rows no longer repeat (QA 17tkuw6e4jr)', () => {
    expect(blockListRowMessage({ type: SERVER_REFUSAL, message: DUPLICATE_OF_STORED_MESSAGE }, undefined)).toBe(
      DUPLICATE_OF_STORED_MESSAGE,
    );
  });

  it("reads the form's own duplicate mark from the rows as they are now", () => {
    expect(blockListRowMessage({ type: 'custom', message: DUPLICATE_OF_ROW_MESSAGE }, undefined)).toBeUndefined();
    expect(
      blockListRowMessage({ type: 'custom', message: DUPLICATE_OF_ROW_MESSAGE }, DUPLICATE_OF_STORED_MESSAGE),
    ).toBe(DUPLICATE_OF_STORED_MESSAGE);
  });

  it('shows any other refusal, and the live duplicate mark of a row with none', () => {
    expect(blockListRowMessage({ type: SERVER_REFUSAL, message: 'Not a sender' }, undefined)).toBe('Not a sender');
    expect(blockListRowMessage(undefined, DUPLICATE_OF_ROW_MESSAGE)).toBe(DUPLICATE_OF_ROW_MESSAGE);
    expect(blockListRowMessage(undefined, undefined)).toBeUndefined();
  });
});
