import { stripXmlDeclaration } from './profile-contract';

export interface ProfileSetting {
  locUri: string;
  value: string;
}

function child(element: Element, name: string): Element | undefined {
  return Array.from(element.children).find(entry => entry.tagName === name);
}

/** The payload's SyncML commands under one root (a profile is a sequence of them); `null` when it is not well-formed XML. */
function parseProfile(payload: string): Element | null {
  const fragment = stripXmlDeclaration(payload);
  const parsed = new DOMParser().parseFromString(`<profile>${fragment}</profile>`, 'application/xml');
  // Firefox returns the error as the document; Chromium and WebKit insert an XHTML <parsererror> into what they parsed
  // so far, so it is matched in any namespace.
  if (
    parsed.doctype ||
    parsed.documentElement.tagName !== 'profile' ||
    parsed.getElementsByTagName('parsererror').length
  ) {
    return null;
  }
  return parsed.documentElement;
}

/** The file the form holds is XML the API can read. Whether its settings exist is the API's answer. */
export function isWellFormedProfileXml(payload: string): boolean {
  return parseProfile(payload) !== null;
}

export function readProfileSettings(payload: string): ProfileSetting[] {
  const profile = parseProfile(payload);
  if (!profile) return [];

  return Array.from(profile.children).flatMap(operation => {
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

/** A LocURI's setting name: its last segment (`…/Experience/AllowWindowsSpotlight` → `AllowWindowsSpotlight`). */
export function settingName(locUri: string): string {
  return locUri.split('/').at(-1) || locUri;
}
