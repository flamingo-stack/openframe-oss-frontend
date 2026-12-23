/** The lines a narrow details row draws between its cells: the device's recovery key dialog shares it and has none. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DetailRow } from './detail-row';

const lines = (row: React.ReactElement) => renderToStaticMarkup(row).match(/\bborder-t\b(?!-)/g)?.length ?? 0;

describe('DetailRow', () => {
  it('draws no line in a two-column row that does not ask for one', () => {
    const cells = [<p key="drive">Drive</p>, <p key="stored">Stored</p>];
    expect(lines(<DetailRow columns={2}>{cells}</DetailRow>)).toBe(0);
    expect(
      lines(
        <DetailRow columns={2} divided>
          {cells}
        </DetailRow>,
      ),
    ).toBe(1);
  });

  it('draws one line in a row of three: the first two cells share theirs', () => {
    expect(
      lines(
        <DetailRow>
          <p>MDM</p>
          <p>Enrolled on</p>
          <p>Last MDM check-in</p>
        </DetailRow>,
      ),
    ).toBe(1);
  });
});
