function btoaUtf8(value: string): string {
  if (typeof window !== 'undefined' && typeof window.btoa === 'function') {
    return window.btoa(value);
  }
  return Buffer.from(value, 'utf8').toString('base64');
}

function atobUtf8(value: string): string | null {
  try {
    // Re-add the `=` padding `toGlobalId` (and the backend) strip — `atob` rejects
    // an unpadded string whose length isn't a multiple of 4.
    const remainder = value.length % 4;
    const padded = remainder ? value + '='.repeat(4 - remainder) : value;
    if (typeof window !== 'undefined' && typeof window.atob === 'function') {
      return window.atob(padded);
    }
    return Buffer.from(padded, 'base64').toString('utf8');
  } catch {
    return null;
  }
}

export interface DecodedGlobalId {
  typename: string;
  rawId: string;
}

export function toGlobalId(typename: string, rawId: string): string {
  // Strip `=` padding to mirror the backend's global-id encoder (e.g.
  // `Base64.getEncoder().withoutPadding()` — observed: `Script:<id>` →
  // `U2NyaXB0Oj…Nw`, no padding). Producing the SAME bytes the backend emits
  // keeps a re-encoded id byte-identical to the server's `node.id`, which matters
  // for: (1) URL-safety — padded `=` percent-encodes to `%3D` in a detail-page
  // route segment and the stray `%` fails the backend base64 decoder; (2) exact
  // id matches — e.g. the notification live-update `store.get(globalId)` lookup
  // against a server-loaded record.
  return btoaUtf8(`${typename}:${rawId}`).replace(/=+$/, '');
}

export function decodeGlobalId(value: string): DecodedGlobalId | null {
  const decoded = atobUtf8(value);
  if (decoded === null) return null;
  const colon = decoded.indexOf(':');
  if (colon < 0) return null;
  const typename = decoded.slice(0, colon);
  const rawId = decoded.slice(colon + 1);
  if (!typename || !rawId) return null;
  return { typename, rawId };
}

export function ensureGlobalIdForType(typename: string, value: string): string {
  const decoded = decodeGlobalId(value);
  if (decoded && decoded.typename === typename) return value;
  return toGlobalId(typename, value);
}

/** The id INSIDE a value known to be a global handle (a `node.id`). For one that may be raw, use `rawIdOfType`. */
export function rawIdOf(value: string): string {
  return decodeGlobalId(value)?.rawId ?? value;
}

/**
 * The raw id inside a `typename` global id; anything else comes back as is. Unlike
 * `rawIdOf`, safe on a value that may already be raw: a 24-hex ObjectId is valid base64
 * too, and the few that decode to something with a colon would otherwise be mangled.
 */
export function rawIdOfType(typename: string, value: string): string {
  const decoded = decodeGlobalId(value);
  return decoded?.typename === typename ? decoded.rawId : value;
}

export function notificationGlobalId(rawId: string): string {
  return ensureGlobalIdForType('Notification', rawId);
}
