/** The computer the installer page is opened on: one the installer runs on, a phone or tablet, or neither. */
export type ClientPlatform = 'windows' | 'macos' | 'mobile' | 'other';

export interface ClientNavigator {
  userAgent: string;
  maxTouchPoints?: number;
  /** Chromium's client hints: `mobile` is the browser's own answer. */
  userAgentData?: { mobile?: boolean };
}

export function detectClientPlatform(navigator: ClientNavigator): ClientPlatform {
  const { userAgent } = navigator;
  if (navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) return 'mobile';
  // An iPad asks for desktop sites as a Mac does; unlike a Mac, it has a touch screen.
  if (/Macintosh|Mac OS X/i.test(userAgent)) return (navigator.maxTouchPoints ?? 0) > 1 ? 'mobile' : 'macos';
  if (/Windows/i.test(userAgent)) return 'windows';
  return 'other';
}
