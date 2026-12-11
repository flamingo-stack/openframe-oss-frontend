import { describe, expect, it } from 'vitest';
import { stripXmlDeclaration } from './profile-contract';
import { isWellFormedProfileXml, readProfileSettings } from './profile-settings';

describe('Windows profile settings preview', () => {
  it('displays the exact paths and text values for multiple commands from the original SyncML fragments', () => {
    const payload =
      '\uFEFF<?xml version="1.0" encoding="utf-8"?>' +
      '<Replace><Item><Target><LocURI>./Device/Vendor/MSFT/Policy/Config/Camera/AllowCamera</LocURI></Target><Data>0</Data></Item></Replace>' +
      '<Add><Item><Target><LocURI>./Device/Test</LocURI></Target><Data><![CDATA[<display> A & B </display>]]></Data></Item>' +
      '<Item><Target><LocURI>./Device/Empty</LocURI></Target><Data /></Item></Add>';

    expect(readProfileSettings(payload)).toEqual([
      { locUri: './Device/Vendor/MSFT/Policy/Config/Camera/AllowCamera', value: '0' },
      { locUri: './Device/Test', value: '<display> A & B </display>' },
      { locUri: './Device/Empty', value: '' },
    ]);
  });

  it('ignores declarations and malformed XML safely', () => {
    expect(readProfileSettings('<!DOCTYPE file [<!ENTITY data "text">]><Add />')).toEqual([]);
    expect(readProfileSettings('<Replace><Item>')).toEqual([]);
  });

  it('tells a well-formed SyncML file from one the API cannot read', () => {
    const replace = '<Replace><Item><Target><LocURI>./Device/A</LocURI></Target><Data>0</Data></Item></Replace>';
    expect(isWellFormedProfileXml(replace)).toBe(true);
    expect(isWellFormedProfileXml('<?xml version="1.0"?>' + replace + replace)).toBe(true);
    expect(isWellFormedProfileXml(replace.replace('</Replace>', ''))).toBe(false);
    expect(isWellFormedProfileXml('not xml <')).toBe(false);
    expect(isWellFormedProfileXml('<!DOCTYPE x><Replace />')).toBe(false);
  });

  it('drops a leading XML declaration, which the API refuses, and leaves any other payload as it is', () => {
    const fragment = '<Replace><Item /></Replace>';
    expect(stripXmlDeclaration('<?xml version="1.0" encoding="utf-8"?>\r\n' + fragment)).toBe(fragment);
    expect(stripXmlDeclaration('\n' + fragment)).toBe('\n' + fragment);
  });
});
