import { describe, expect, it } from 'vitest';
import { withScope, withSelected } from './facet-options';

type Row = { value: string; count: number };

describe('withScope (CU-17tkuw6erma)', () => {
  const scope: Row[] = [
    { value: 'WINDOWS', count: 5 },
    { value: 'MACOS', count: 2 },
    { value: 'LINUX', count: 1 },
  ];

  it('appends the scope values the options leave out at 0, after the options, in the scope order', () => {
    expect(withScope([{ value: 'MACOS', count: 2 }], scope)).toEqual([
      { value: 'MACOS', count: 2 },
      { value: 'WINDOWS', count: 0 },
      { value: 'LINUX', count: 0 },
    ]);
  });

  it('offers every scope value at 0 when the options are empty', () => {
    expect(withScope<Row>([], scope)).toEqual(scope.map(({ value }) => ({ value, count: 0 })));
  });

  it('keeps the options as they are without a scope', () => {
    const options = [{ value: 'MACOS', count: 2 }];
    expect(withScope(options, undefined)).toEqual(options);
    expect(withScope(options, null)).toEqual(options);
  });

  it('keeps a row its other fields, a customer its name', () => {
    expect(withScope<Row & { label: string }>([], [{ value: 'o1', label: 'Acme', count: 4 }])).toEqual([
      { value: 'o1', label: 'Acme', count: 0 },
    ]);
  });

  it('offers a value the scope repeats once', () => {
    expect(withScope<Row>([], [scope[0], scope[0]])).toEqual([{ value: 'WINDOWS', count: 0 }]);
  });

  it('leaves a ticked value outside the scope to withSelected', () => {
    const offered = withSelected(withScope<Row>([], scope.slice(0, 1)), ['BSD'], value => ({ value, count: 0 }));
    expect(offered).toEqual([
      { value: 'WINDOWS', count: 0 },
      { value: 'BSD', count: 0 },
    ]);
  });
});
