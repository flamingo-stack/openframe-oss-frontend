export interface ProfileSetting {
  locUri: string;
  value: string;
}

const XML_PROLOG = /^<\?xml\s+[^?]+\?>/;

function child(element: Element, name: string): Element | undefined {
  return Array.from(element.children).find(entry => entry.tagName === name);
}

export function readProfileSettings(payload: string): ProfileSetting[] {
  const fragment = payload.trimStart().replace(XML_PROLOG, '');
  const document = new DOMParser().parseFromString(`<profile>${fragment}</profile>`, 'application/xml');
  if (
    document.doctype ||
    document.documentElement.tagName !== 'profile' ||
    document.getElementsByTagNameNS('http://www.mozilla.org/newlayout/xml/parsererror.xml', 'parsererror').length
  ) {
    return [];
  }

  return Array.from(document.documentElement.children).flatMap(operation => {
    if (operation.tagName !== 'Add' && operation.tagName !== 'Replace') return [];
    return Array.from(operation.children).flatMap(item => {
      if (item.tagName !== 'Item') return [];
      const target = child(item, 'Target');
      const locUri = target && child(target, 'LocURI')?.textContent?.trim();
      const value = child(item, 'Data')?.textContent;
      return locUri && value != null ? [{ locUri, value }] : [];
    });
  });
}
